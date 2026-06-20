import { PrismaClient } from '@prisma/client';
import nodemailer from 'nodemailer';
import crypto from 'crypto';

const prisma = new PrismaClient();

function log(level: 'INFO' | 'WARN' | 'ERROR' | 'DEBUG', module: string, message: string, data?: unknown) {
  const ts = new Date().toISOString().replace('T', ' ').slice(0, 19);
  const levelColors = { INFO: '\x1b[32m', WARN: '\x1b[33m', ERROR: '\x1b[31m', DEBUG: '\x1b[36m' };
  const reset = '\x1b[0m';
  const dim = '\x1b[2m';
  
  const dataStr = data ? ` ${dim}${JSON.stringify(data)}${reset}` : '';
  console.log(`${dim}${ts}${reset} ${levelColors[level]}[${level}]${reset} ${levelColors[level]}[${module}]${reset} ${message}${dataStr}`);
}

interface AlertConfig {
  enabled: boolean;
  failureThreshold: number;
  cooldownMinutes: number;
  adminEmail?: string;
  adminWechatWebhook?: string;
  adminPhone?: string;
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
const DEFAULT_ALERT_CONFIG: AlertConfig = {
  enabled: true,
  failureThreshold: 3,
  cooldownMinutes: 60,
};

interface FailureRecord {
  userId: string;
  pushType: string;
  error: string;
  timestamp: Date;
}

let failureHistory: FailureRecord[] = [];
let lastAlertTime: Date | null = null;

interface PushConfig {
  enabled: boolean;
  pushType: 'webpush' | 'wechat' | 'email' | 'sms';
  wechatWebhook?: string;
  emailConfig?: {
    smtpHost: string;
    smtpPort: number;
    email: string;
    password: string;
    toEmail: string;
  };
  smsConfig?: {
    provider: 'twilio' | 'aliyun' | 'tencent';
    accessKeyId?: string;
    accessKeySecret?: string;
    toNumber: string;
    signName?: string;
    templateCode?: string;
  };
  dailySummaryTime: string;
  summaryTypes: {
    checkin: boolean;
    points: boolean;
    streak: boolean;
    rank: boolean;
    notes: boolean;
  };
}

interface DailySummary {
  date: string;
  checkinCount: number;
  checkinDetails: { category: string; icon: string; points: number }[];
  totalPoints: number;
  currentStreak: number;
  currentRank: string;
  notesCount: number;
  message: string;
}

const CATEGORY_ICONS: Record<string, string> = {
  HEALTH: '❤️',
  STUDY: '📚',
  WORK: '💼',
  DISCIPLINE: '🎯',
  REVIEW: '📝',
  health: '❤️',
  study: '📚',
  work: '💼',
  discipline: '🎯',
  review: '📝',
};

export async function generateDailySummary(
  userId: string,
  summaryTypes: PushConfig['summaryTypes']
): Promise<DailySummary> {
  log('DEBUG', 'Summary', `开始生成用户 ${userId} 的每日总结`);
  
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);

  log('DEBUG', 'Summary', `查询日期范围`, { today: today.toISOString(), tomorrow: tomorrow.toISOString() });

  const checkIns = await prisma.checkIn.findMany({
    where: {
      userId,
      timestamp: { gte: today, lt: tomorrow },
    },
  });

  log('DEBUG', 'Summary', `查询到 ${checkIns.length} 条今日打卡记录`);

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { points: true },
  });

  const notes = await prisma.note.count({
    where: {
      userId,
      createdAt: { gte: today, lt: tomorrow },
    },
  });

  log('DEBUG', 'Summary', `用户积分: ${user?.points || 0}, 今日笔记: ${notes}`);

  const allCheckIns = await prisma.checkIn.findMany({
    where: { userId },
    select: { timestamp: true },
    orderBy: { timestamp: 'asc' },
  });

  let streak = 0;
  const dates = [...new Set(allCheckIns.map(c => c.timestamp.toISOString().split('T')[0]))].sort().reverse() as string[];
  if (dates.length > 0) {
    const todayStr = today.toISOString().split('T')[0];
    const yesterdayStr = new Date(today.getTime() - 86400000).toISOString().split('T')[0];
    
    if (dates[0] === todayStr || dates[0] === yesterdayStr) {
      streak = 1;
      for (let i = 1; i < dates.length; i++) {
        const prev = new Date(dates[i - 1] as string);
        const curr = new Date(dates[i] as string);
        const diff = (prev.getTime() - curr.getTime()) / 86400000;
        if (diff === 1) streak++;
        else break;
      }
    }
  }

  log('DEBUG', 'Summary', `计算连续天数: ${streak}`);

  const totalPoints = user?.points || 0;
  const rankName = getRankByPoints(totalPoints);

  const checkinDetails = checkIns.map(c => ({
    category: c.category,
    icon: CATEGORY_ICONS[c.category] || '📌',
    points: c.points,
  }));

  let message = `🌟 今日成长总结\n\n`;

  if (summaryTypes.checkin) {
    if (checkIns.length > 0) {
      message += `✅ 打卡完成: ${checkIns.length}/5\n`;
      checkinDetails.forEach(c => {
        message += `  ${c.icon} ${c.category} +${c.points}分\n`;
      });
    } else {
      message += `❌ 今日还未打卡，快去行动吧！\n`;
    }
  }

  if (summaryTypes.points) {
    message += `\n📊 累计积分: ${totalPoints}分\n`;
  }

  if (summaryTypes.streak) {
    message += `🔥 连续天数: ${streak}天\n`;
  }

  if (summaryTypes.rank) {
    message += `🏆 当前段位: ${rankName}\n`;
  }

  if (summaryTypes.notes && notes > 0) {
    message += `📝 今日笔记: ${notes}篇\n`;
  }

  message += `\n💪 明天继续加油！`;

  log('INFO', 'Summary', `用户 ${userId} 每日总结生成完成`, {
    checkinCount: checkIns.length,
    totalPoints,
    streak,
    rankName
  });

  return {
    date: today.toLocaleDateString('zh-CN'),
    checkinCount: checkIns.length,
    checkinDetails,
    totalPoints,
    currentStreak: streak,
    currentRank: rankName,
    notesCount: notes,
    message,
  };
}

function getRankByPoints(points: number): string {
  if (points >= 10000) return '传奇';
  if (points >= 5000) return '大师';
  if (points >= 2000) return '专家';
  if (points >= 1000) return '精英';
  if (points >= 500) return '进阶';
  if (points >= 100) return '新手';
  return '入门';
}

export async function sendEmailNotification(
  config: NonNullable<PushConfig['emailConfig']>,
  summary: DailySummary
): Promise<{ success: boolean; message: string }> {
  log('INFO', 'Email', `开始发送邮件`, { 
    smtpHost: config.smtpHost, 
    smtpPort: config.smtpPort,
    from: config.email,
    to: config.toEmail 
  });

  try {
    const transporter = nodemailer.createTransport({
      host: config.smtpHost,
      port: config.smtpPort || 587,
      secure: config.smtpPort === 465,
      auth: { user: config.email, pass: '***' },
      logger: true,
      debug: true,
    });

    log('DEBUG', 'Email', 'SMTP 传输器已创建');

    const mailOptions = {
      from: config.email,
      to: config.toEmail,
      subject: `🌱 成长仪表盘 - ${summary.date} 每日总结`,
      html: summary.message.replace(/\n/g, '<br>'),
      text: summary.message,
    };

    log('DEBUG', 'Email', '准备发送邮件', { subject: mailOptions.subject });

    await transporter.sendMail({
      from: config.email,
      to: config.toEmail,
      subject: `🌱 成长仪表盘 - ${summary.date} 每日总结`,
      html: summary.message.replace(/\n/g, '<br>'),
      text: summary.message,
    });

    log('INFO', 'Email', `邮件发送成功`, { to: config.toEmail });
    return { success: true, message: '邮件发送成功' };
  } catch (error) {
    log('ERROR', 'Email', `邮件发送失败`, { 
      error: (error instanceof Error ? error.message : String(error)), 
      code: (error as { code?: string }).code,
      command: error.command 
    });
    return { success: false, message: `邮件发送失败: ${(error instanceof Error ? error.message : String(error))}` };
  }
}

export async function sendWechatNotification(
  webhook: string,
  summary: DailySummary
): Promise<{ success: boolean; message: string }> {
  log('INFO', 'WeChat', `开始发送微信消息`, { 
    webhookUrl: webhook.substring(0, 50) + '...' 
  });

  try {
    const payload = {
      msgtype: 'text',
      text: { content: summary.message },
    };

    log('DEBUG', 'WeChat', '请求体准备完成', { msgtype: payload.msgtype });

    const response = await fetch(webhook, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    log('DEBUG', 'WeChat', `收到响应`, { status: response.status });

    const result = await response.json() as { errcode?: number; Code?: string; errmsg?: string };
    
    if (result.errcode === 0) {
      log('INFO', 'WeChat', `微信消息发送成功`);
      return { success: true, message: '微信消息发送成功' };
    }
    
    log('ERROR', 'WeChat', `微信消息发送失败`, { errcode: result.errcode, errmsg: result.errmsg });
    return { success: false, message: `微信消息发送失败: ${result.errmsg}` };
  } catch (error) {
    log('ERROR', 'WeChat', `微信消息发送异常`, { error: (error instanceof Error ? error.message : String(error)) });
    return { success: false, message: `微信消息发送失败: ${(error instanceof Error ? error.message : String(error))}` };
  }
}

export async function sendSmsNotification(
  config: NonNullable<PushConfig['smsConfig']>,
  summary: DailySummary
): Promise<{ success: boolean; message: string }> {
  log('INFO', 'SMS', `开始发送短信`, { 
    provider: config.provider,
    toNumber: config.toNumber 
  });

  if (config.provider !== 'aliyun') {
    log('WARN', 'SMS', `不支持的短信服务商: ${config.provider}`);
    return { success: false, message: '仅支持阿里云短信服务' };
  }

  if (!config.accessKeyId || !config.accessKeySecret) {
    log('ERROR', 'SMS', '阿里云短信配置不完整', { 
      hasAccessKeyId: !!config.accessKeyId, 
      hasAccessKeySecret: !!config.accessKeySecret 
    });
    return { success: false, message: '阿里云短信配置不完整' };
  }

  try {
    const timestamp = new Date().toISOString().replace(/\.\d{3}/, '');
    const signatureNonce = Math.random().toString(36).substring(2);

    const params = new URLSearchParams({
      AccessKeyId: config.accessKeyId,
      Action: 'SendSms',
      Format: 'JSON',
      PhoneNumbers: config.toNumber,
      RegionId: 'cn-hangzhou',
      SignName: config.signName || '成长仪表盘',
      SignatureMethod: 'HMAC-SHA1',
      SignatureNonce: signatureNonce,
      SignatureVersion: '1.0',
      TemplateCode: config.templateCode || 'SMS_123456789',
      TemplateParam: JSON.stringify({ content: summary.message.slice(0, 100) }),
      Timestamp: timestamp,
      Version: '2017-05-25',
    });

    log('DEBUG', 'SMS', '请求参数准备完成', { 
      phoneNumbers: config.toNumber,
      signName: config.signName || '成长仪表盘'
    });

    const stringToSign = `POST&${encodeURIComponent('/')}&${encodeURIComponent(params.toString())}`;
    const hmac = crypto.createHmac('sha1', `${config.accessKeySecret}&`);
    hmac.update(stringToSign);
    const signature = hmac.digest('base64');
    params.set('Signature', signature);

    log('DEBUG', 'SMS', '签名计算完成，准备发送请求');

    const response = await fetch('https://dysmsapi.aliyuncs.com/', {
      method: 'POST',
      body: params,
    });

    log('DEBUG', 'SMS', `收到响应`, { status: response.status });

    const result = await response.json() as { errcode?: number; Code?: string; errmsg?: string };
    
    if (result.Code === 'OK') {
      log('INFO', 'SMS', `短信发送成功`, { bizId: result.BizId });
      return { success: true, message: '短信发送成功' };
    }
    
    log('ERROR', 'SMS', `短信发送失败`, { code: result.Code, message: result.Message });
    return { success: false, message: `短信发送失败: ${result.Message}` };
  } catch (error) {
    log('ERROR', 'SMS', `短信发送异常`, { error: (error instanceof Error ? error.message : String(error)) });
    return { success: false, message: `短信发送失败: ${(error instanceof Error ? error.message : String(error))}` };
  }
}

async function sendAdminAlert(config: AlertConfig, failures: FailureRecord[]): Promise<void> {
  const failureCount = failures.length;
  const recentFailures = failures.slice(-10);
  
  let alertMessage = `🚨 推送服务告警\n\n`;
  alertMessage += `⏰ 时间: ${new Date().toLocaleString('zh-CN')}\n`;
  alertMessage += `📊 失败次数: ${failureCount} 次\n\n`;
  alertMessage += `📋 最近失败记录:\n`;
  
  recentFailures.forEach((f, i) => {
    alertMessage += `${i + 1}. 用户 ${f.userId} (${f.pushType}): ${f.error}\n`;
  });
  
  alertMessage += `\n⚠️ 请及时检查推送服务状态`;

  log('WARN', 'Alert', `触发管理员告警`, { failureCount, threshold: config.failureThreshold });

  if (config.adminEmail) {
    try {
      const transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST || 'smtp.gmail.com',
        port: parseInt(process.env.SMTP_PORT || '587'),
        secure: process.env.SMTP_PORT === '465',
        auth: { 
          user: process.env.SMTP_USER || '', 
          pass: process.env.SMTP_PASS || '' 
        },
      });

      await transporter.sendMail({
        from: process.env.SMTP_USER || 'noreply@example.com',
        to: config.adminEmail,
        subject: `🚨 成长仪表盘推送服务告警 - ${failureCount} 次失败`,
        text: alertMessage,
      });

      log('INFO', 'Alert', `管理员邮件告警已发送`, { to: config.adminEmail });
    } catch (error) {
      log('ERROR', 'Alert', `管理员邮件告警发送失败`, { error: (error instanceof Error ? error.message : String(error)) });
    }
  }

  if (config.adminWechatWebhook) {
    try {
      await fetch(config.adminWechatWebhook, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          msgtype: 'text',
          text: { content: alertMessage },
        }),
      });

      log('INFO', 'Alert', `管理员微信告警已发送`);
    } catch (error) {
      log('ERROR', 'Alert', `管理员微信告警发送失败`, { error: (error instanceof Error ? error.message : String(error)) });
    }
  }

  if (config.adminPhone) {
    log('INFO', 'Alert', `管理员短信告警待实现`, { phone: config.adminPhone });
  }
}

function recordFailure(userId: string, pushType: string, error: string): void {
  failureHistory.push({
    userId,
    pushType,
    error,
    timestamp: new Date(),
  });

  const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
  failureHistory = failureHistory.filter(f => f.timestamp > oneHourAgo);

  log('DEBUG', 'Alert', `记录失败`, { 
    userId, 
    pushType, 
    error, 
    totalFailures: failureHistory.length 
  });
}

async function checkAndTriggerAlert(alertConfig: AlertConfig): Promise<void> {
  if (!alertConfig.enabled) return;

  const recentFailures = failureHistory.filter(
    f => f.timestamp > new Date(Date.now() - 60 * 60 * 1000)
  );

  if (recentFailures.length < alertConfig.failureThreshold) {
    return;
  }

  if (lastAlertTime) {
    const cooldownMs = alertConfig.cooldownMinutes * 60 * 1000;
    const timeSinceLastAlert = Date.now() - lastAlertTime.getTime();
    if (timeSinceLastAlert < cooldownMs) {
      log('DEBUG', 'Alert', `告警冷却中，跳过`, { 
        timeSinceLastAlert: Math.round(timeSinceLastAlert / 1000 / 60),
        cooldownMinutes: alertConfig.cooldownMinutes 
      });
      return;
    }
  }

  lastAlertTime = new Date();
  await sendAdminAlert(alertConfig, recentFailures);
}

export async function runDailyPushScheduler() {
  log('INFO', 'Scheduler', '📅 每日推送调度器已启动');
  log('INFO', 'Scheduler', '将每分钟检查一次推送任务');

  const alertConfig: AlertConfig = {
    enabled: process.env.ALERT_ENABLED !== 'false',
    failureThreshold: parseInt(process.env.ALERT_FAILURE_THRESHOLD || '3'),
    cooldownMinutes: parseInt(process.env.ALERT_COOLDOWN_MINUTES || '60'),
    adminEmail: process.env.ADMIN_EMAIL,
    adminWechatWebhook: process.env.ADMIN_WECHAT_WEBHOOK,
    adminPhone: process.env.ADMIN_PHONE,
  };

  log('INFO', 'Scheduler', '告警配置加载完成', {
    enabled: alertConfig.enabled,
    threshold: alertConfig.failureThreshold,
    cooldown: `${alertConfig.cooldownMinutes}分钟`,
    hasAdminEmail: !!alertConfig.adminEmail,
    hasAdminWechat: !!alertConfig.adminWechatWebhook,
  });

  let checkCount = 0;

  const checkAndSend = async () => {
    checkCount++;
    const now = new Date();
    const currentTime = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;

    log('DEBUG', 'Scheduler', `第 ${checkCount} 次检查`, { currentTime });

    try {
      const users = await prisma.user.findMany({
        select: { id: true, name: true },
      });

      log('DEBUG', 'Scheduler', `查询到 ${users.length} 个用户`);

      let processedCount = 0;
      let successCount = 0;
      let failCount = 0;
      let skipCount = 0;

      for (const user of users) {
        const startTime = Date.now();
        
        try {
          log('DEBUG', 'Scheduler', `处理用户 ${user.id}`, { userName: user.name });

          const configStr = await prisma.$queryRaw<{ value: string }[]>`
            SELECT value FROM UserSettings WHERE userId = ${user.id} AND key = 'pushConfig'
          `;

          if (!configStr[0]?.value) {
            log('DEBUG', 'Scheduler', `用户 ${user.id} 没有推送配置，跳过`);
            skipCount++;
            continue;
          }

          let config: PushConfig;
          try {
            config = JSON.parse(configStr[0].value);
          } catch (parseError) {
            log('WARN', 'Scheduler', `用户 ${user.id} 推送配置解析失败`, { error: String(parseError) });
            skipCount++;
            continue;
          }

          log('DEBUG', 'Scheduler', `用户 ${user.id} 推送配置`, { 
            enabled: config.enabled, 
            pushType: config.pushType,
            dailySummaryTime: config.dailySummaryTime 
          });

          if (!config.enabled) {
            log('DEBUG', 'Scheduler', `用户 ${user.id} 推送未启用，跳过`);
            skipCount++;
            continue;
          }

          if (config.dailySummaryTime !== currentTime) {
            log('DEBUG', 'Scheduler', `用户 ${user.id} 推送时间不匹配`, { 
              configTime: config.dailySummaryTime, 
              currentTime 
            });
            skipCount++;
            continue;
          }

          log('INFO', 'Scheduler', `⏰ 用户 ${user.id} 到达推送时间，开始处理`, { 
            pushType: config.pushType,
            time: currentTime 
          });

          processedCount++;

          log('INFO', 'Scheduler', `生成用户 ${user.id} 的每日总结`);
          const summary = await generateDailySummary(user.id, config.summaryTypes);

          let result = { success: false, message: '未知错误' };

          log('INFO', 'Scheduler', `开始发送推送`, { pushType: config.pushType });

          switch (config.pushType) {
            case 'email':
              if (config.emailConfig) {
                log('DEBUG', 'Scheduler', `使用邮件渠道发送`);
                result = await sendEmailNotification(config.emailConfig, summary);
              } else {
                log('WARN', 'Scheduler', `用户 ${user.id} 邮件配置不完整`);
                result = { success: false, message: '邮件配置不完整' };
              }
              break;
            case 'wechat':
              if (config.wechatWebhook) {
                log('DEBUG', 'Scheduler', `使用微信渠道发送`);
                result = await sendWechatNotification(config.wechatWebhook, summary);
              } else {
                log('WARN', 'Scheduler', `用户 ${user.id} 微信 Webhook 未配置`);
                result = { success: false, message: '微信 Webhook 未配置' };
              }
              break;
            case 'sms':
              if (config.smsConfig) {
                log('DEBUG', 'Scheduler', `使用短信渠道发送`);
                result = await sendSmsNotification(config.smsConfig, summary);
              } else {
                log('WARN', 'Scheduler', `用户 ${user.id} 短信配置不完整`);
                result = { success: false, message: '短信配置不完整' };
              }
              break;
            case 'webpush':
              log('DEBUG', 'Scheduler', `浏览器通知需要前端触发`);
              result = { success: true, message: '浏览器通知需要前端触发' };
              break;
          }

          const elapsed = Date.now() - startTime;

          if (result.success) {
            successCount++;
            log('INFO', 'Scheduler', `✅ 用户 ${user.id} 推送成功`, { 
              pushType: config.pushType,
              elapsed: `${elapsed}ms`,
              message: result.message 
            });
          } else {
            failCount++;
            recordFailure(user.id, config.pushType, result.message);
            log('ERROR', 'Scheduler', `❌ 用户 ${user.id} 推送失败`, { 
              pushType: config.pushType,
              elapsed: `${elapsed}ms`,
              error: result.message 
            });
          }

          log('DEBUG', 'Scheduler', `创建通知记录`);
          await prisma.notification.create({
            data: {
              userId: user.id,
              type: 'daily_summary',
              title: '每日成长总结',
              message: summary.message.slice(0, 200),
            },
          });

        } catch (userError) {
          failCount++;
          recordFailure(user.id, 'unknown', (userError instanceof Error ? userError.message : String(userError)));
          log('ERROR', 'Scheduler', `处理用户 ${user.id} 时发生异常`, { 
            error: (userError instanceof Error ? userError.message : String(userError)),
            stack: userError.stack 
          });
        }
      }

      if (processedCount > 0 || skipCount > 0) {
        log('INFO', 'Scheduler', `本轮检查完成`, { 
          totalUsers: users.length,
          processed: processedCount,
          success: successCount,
          failed: failCount,
          skipped: skipCount 
        });

        if (failCount > 0) {
          await checkAndTriggerAlert(alertConfig);
        }
      }

    } catch (dbError) {
      log('ERROR', 'Scheduler', '数据库查询失败', { 
        error: (dbError instanceof Error ? dbError.message : String(dbError)),
        stack: dbError.stack 
      });
    }
  };

  setInterval(checkAndSend, 60000);
  log('INFO', 'Scheduler', '定时器已设置，60秒后开始首次检查');
  checkAndSend();
}

export function startScheduler() {
  log('INFO', 'Scheduler', '🚀 启动推送调度器...');
  runDailyPushScheduler().catch((error) => {
    log('ERROR', 'Scheduler', '调度器启动失败', { error: (error instanceof Error ? error.message : String(error)), stack: error.stack });
  });
}
