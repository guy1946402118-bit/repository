import { Router } from 'express';
import nodemailer from 'nodemailer';
import { authenticate, AuthRequest } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import crypto from 'crypto';
import { generateDailySummary, sendEmailNotification, sendWechatNotification, sendSmsNotification } from '../services/pushScheduler.js';

const router = Router();

router.post('/trigger', authenticate, asyncHandler(async (req: AuthRequest, res) => {
  const { userId, summaryTypes } = req.body;
  const targetUserId = userId || req.user?.id;
  
  if (!targetUserId) {
    return res.status(400).json({ success: false, message: '用户ID不能为空' });
  }

  console.log(`[PushTrigger] 手动触发推送，用户: ${targetUserId}`);

  try {
    const types = summaryTypes || {
      checkin: true,
      points: true,
      streak: true,
      rank: true,
      notes: true,
    };

    const summary = await generateDailySummary(targetUserId, types);

    res.json({ 
      success: true, 
      message: '推送任务已生成',
      data: {
        summary,
        timestamp: new Date().toISOString(),
      }
    });
  } catch (error) {
    console.error('[PushTrigger] 推送任务失败:', error);
    res.status(500).json({ 
      success: false, 
      message: `推送任务失败: ${(error instanceof Error ? error.message : String(error))}`,
      error: error.stack
    });
  }
}));

router.post('/test', authenticate, asyncHandler(async (req: AuthRequest, res) => {
  const { pushType, config } = req.body;

  if (!pushType) {
    return res.status(400).json({ success: false, message: '推送类型不能为空' });
  }

  const testSummary = {
    date: new Date().toLocaleDateString('zh-CN'),
    checkinCount: 3,
    checkinDetails: [
      { category: 'HEALTH', icon: '❤️', points: 10 },
      { category: 'STUDY', icon: '📚', points: 15 },
    ],
    totalPoints: 125,
    currentStreak: 7,
    currentRank: '进阶',
    notesCount: 2,
    message: `🌟 今日成长总结\n\n✅ 打卡完成: 3/5\n  ❤️ HEALTH +10分\n  📚 STUDY +15分\n\n📊 累计积分: 125分\n🔥 连续天数: 7天\n🏆 当前段位: 进阶\n📝 今日笔记: 2篇\n\n💪 明天继续加油！`,
  };

  let result = { success: false, message: '未知错误' };

  try {
    switch (pushType) {
      case 'email':
        if (config?.emailConfig) {
          result = await sendEmailNotification(config.emailConfig, testSummary);
        } else {
          result = { success: false, message: '邮件配置不完整' };
        }
        break;
      case 'wechat':
        if (config?.wechatWebhook) {
          result = await sendWechatNotification(config.wechatWebhook, testSummary);
        } else {
          result = { success: false, message: '微信 Webhook 未配置' };
        }
        break;
      case 'sms':
        if (config?.smsConfig) {
          result = await sendSmsNotification(config.smsConfig, testSummary);
        } else {
          result = { success: false, message: '短信配置不完整' };
        }
        break;
      case 'webpush':
        result = { success: true, message: '浏览器通知需要前端触发' };
        break;
      default:
        result = { success: false, message: '不支持的推送类型' };
    }

    res.json(result);
  } catch (error) {
    console.error('[PushTest] 测试推送失败:', error);
    res.status(500).json({ 
      success: false, 
      message: `测试推送失败: ${(error instanceof Error ? error.message : String(error))}` 
    });
  }
}));

router.post('/email', authenticate, asyncHandler(async (req: AuthRequest, res) => {
  const { smtpHost, smtpPort, email, password, toEmail, subject, htmlContent, textContent } = req.body;

  if (!smtpHost || !email || !password || !toEmail) {
    return res.status(400).json({ success: false, message: '邮件配置不完整' });
  }

  try {
    const transporter = nodemailer.createTransport({
      host: smtpHost,
      port: smtpPort || 587,
      secure: smtpPort === 465,
      auth: { user: email, pass: password },
    });

    await transporter.sendMail({
      from: email,
      to: toEmail,
      subject: subject || '成长仪表盘通知',
      html: htmlContent,
      text: textContent || htmlContent?.replace(/<[^>]*>/g, ''),
    });

    res.json({ success: true, message: '邮件发送成功' });
  } catch (error) {
    console.error('Email send error:', error);
    res.status(500).json({ success: false, message: `邮件发送失败: ${(error instanceof Error ? error.message : String(error))}` });
  }
}));

router.post('/sms', authenticate, asyncHandler(async (req: AuthRequest, res) => {
  const { provider, toNumber, message, accessKeyId, accessKeySecret, signName, templateCode, templateParam } = req.body;

  if (!provider || !toNumber || !message) {
    return res.status(400).json({ success: false, message: '短信配置不完整' });
  }

  try {
    if (provider === 'aliyun') {
      if (!accessKeyId || !accessKeySecret) {
        return res.status(400).json({ success: false, message: '阿里云短信配置不完整' });
      }
      
      const timestamp = new Date().toISOString().replace(/\.\d{3}/, '');
      const signatureNonce = Math.random().toString(36).substring(2);
      
      const params = new URLSearchParams({
        AccessKeyId: accessKeyId,
        Action: 'SendSms',
        Format: 'JSON',
        PhoneNumbers: toNumber,
        RegionId: 'cn-hangzhou',
        SignName: signName || '成长仪表盘',
        SignatureMethod: 'HMAC-SHA1',
        SignatureNonce: signatureNonce,
        SignatureVersion: '1.0',
        TemplateCode: templateCode || 'SMS_123456789',
        TemplateParam: templateParam || JSON.stringify({ code: message.slice(0, 6) }),
        Timestamp: timestamp,
        Version: '2017-05-25',
      });

      const stringToSign = `POST&${encodeURIComponent('/')}&${encodeURIComponent(params.toString())}`;
      const hmac = crypto.createHmac('sha1', `${accessKeySecret}&`);
      hmac.update(stringToSign);
      const signature = hmac.digest('base64');
      params.set('Signature', signature);

      const response = await fetch('https://dysmsapi.aliyuncs.com/', {
        method: 'POST',
        body: params,
      });

      const result = await response.json() as { errcode?: number; errmsg?: string; success?: boolean; message?: string };
      if (result.Code === 'OK') {
        res.json({ success: true, message: '短信发送成功' });
      } else {
        res.status(500).json({ success: false, message: `短信发送失败: ${result.Message}` });
      }
    } else if (provider === 'tencent') {
      res.json({ success: false, message: '腾讯云短信需要配置 SDK，请联系管理员' });
    } else if (provider === 'twilio') {
      res.json({ success: false, message: 'Twilio 短信需要配置 SDK，请联系管理员' });
    } else {
      res.status(400).json({ success: false, message: '不支持的短信服务商' });
    }
  } catch (error) {
    console.error('SMS send error:', error);
    res.status(500).json({ success: false, message: `短信发送失败: ${(error instanceof Error ? error.message : String(error))}` });
  }
}));

router.post('/wechat', authenticate, asyncHandler(async (req: AuthRequest, res) => {
  const { webhook, message } = req.body;

  if (!webhook) {
    return res.status(400).json({ success: false, message: 'Webhook 地址不能为空' });
  }

  try {
    const response = await fetch(webhook, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        msgtype: 'text',
        text: { content: message },
      }),
    });

    const result = await response.json() as { errcode?: number; errmsg?: string; success?: boolean; message?: string };
    if (result.errcode === 0) {
      res.json({ success: true, message: '微信消息发送成功' });
    } else {
      res.status(500).json({ success: false, message: `微信消息发送失败: ${result.errmsg}` });
    }
  } catch (error) {
    console.error('WeChat send error:', error);
    res.status(500).json({ success: false, message: `微信消息发送失败: ${(error instanceof Error ? error.message : String(error))}` });
  }
}));

router.post('/browser', authenticate, asyncHandler(async (req: AuthRequest, res) => {
  const { title, body, icon, tag } = req.body;

  res.json({ 
    success: true, 
    message: '浏览器通知需要前端触发',
    data: { title, body, icon: icon || '/icon-192.png', tag: tag || 'notification' }
  });
}));

export default router;
