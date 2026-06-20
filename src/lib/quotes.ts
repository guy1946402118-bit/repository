export type BookSource = '经典' | '原子习惯' | '纳瓦尔宝典' | '原则' | '自定义';

export interface Quote {
  id: number;
  text: string;
  author: string;
  category: 'motivation' | 'wisdom' | 'success' | 'growth' | 'discipline';
  tags: string[];
  source: BookSource;
}

const CLASSIC_QUOTES: Omit<Quote, 'source'>[] = [
  { id: 1, text: "成就伟业的唯一途径是热爱你所做的事。", author: "史蒂夫·乔布斯", category: "success", tags: ["热爱", "事业"] },
  { id: 2, text: "成功不是终点，失败也不是终结，唯有继续前行的勇气才最重要。", author: "温斯顿·丘吉尔", category: "motivation", tags: ["坚持", "勇气"] },
  { id: 3, text: "未来属于那些相信自己梦想之美的人。", author: "埃莉诺·罗斯福", category: "growth", tags: ["梦想", "未来"] },
  { id: 4, text: "重要的是不要停下来，哪怕走得慢一点也没关系。", author: "孔子", category: "discipline", tags: ["坚持", "耐心"] },
  { id: 5, text: "成功的秘诀就是开始行动。", author: "马克·吐温", category: "motivation", tags: ["行动", "开始"] },
  { id: 6, text: "实现目标后得到的，不如在追求目标过程中成为的那个人重要。", author: "齐格·齐格拉", category: "growth", tags: ["目标", "蜕变"] },
  { id: 7, text: "唯一不可能的旅程，是你从未开始的那个旅程。", author: "托尼·罗宾斯", category: "motivation", tags: ["旅程", "开始"] },
  { id: 8, text: "自律是连接目标与成就的桥梁。", author: "吉姆·罗恩", category: "discipline", tags: ["自律", "目标"] },
  { id: 9, text: "成功通常属于那些忙于工作而无暇寻找它的人。", author: "亨利·大卫·梭罗", category: "success", tags: ["专注", "努力"] },
  { id: 10, text: "不要盯着时钟看；要像时钟一样，一直向前走。", author: "萨姆·莱文森", category: "discipline", tags: ["坚持", "时间"] },
  { id: 11, text: "种一棵树最好的时间是二十年前，其次是现在。", author: "中国谚语", category: "growth", tags: ["行动", "机遇"] },
  { id: 12, text: "你的时间是有限的，不要浪费去过别人的生活。", author: "史蒂夫·乔布斯", category: "wisdom", tags: ["真实", "时间"] },
  { id: 13, text: "你注定成为的人，只能由你自己决定。", author: "拉尔夫·瓦尔多·爱默生", category: "growth", tags: ["选择", "命运"] },
  { id: 14, text: "每个冠军都曾是拒绝放弃的挑战者。", author: "洛奇·巴尔博亚", category: "motivation", tags: ["冠军", "坚持"] },
  { id: 15, text: "每天微小的改进，随着时间的推移，会带来惊人的结果。", author: "罗宾·夏尔马", category: "growth", tags: ["习惯", "复利"] },
  { id: 16, text: "你为某件事付出越多，当你实现它时感受就会越深。", author: "佚名", category: "success", tags: ["努力", "成就"] },
  { id: 17, text: "敢于梦想，敢于失败。", author: "诺曼·沃恩", category: "motivation", tags: ["梦想", "勇气"] },
  { id: 18, text: "事情在完成之前看起来总是不可能的。", author: "纳尔逊·曼德拉", category: "motivation", tags: ["不可能", "成就"] },
  { id: 19, text: "我们可能会遭遇许多失败，但绝不能被打败。", author: "玛雅·安杰卢", category: "discipline", tags: ["韧性", "挫折"] },
  { id: 20, text: "相信你能做到，你就已经成功了一半。", author: "西奥多·罗斯福", category: "success", tags: ["信念", "自信"] },
  { id: 21, text: "心态决定一切。你想成为什么样的人，就会成为什么样的人。", author: "佛陀", category: "wisdom", tags: ["心态", "思想"] },
  { id: 22, text: "追求进步，而非完美。", author: "佚名", category: "growth", tags: ["进步", "完美主义"] },
  { id: 23, text: "跌倒七次，第八次站起来。", author: "日本谚语", category: "discipline", tags: ["韧性", "坚持"] },
  { id: 24, text: "限制我们明天实现的唯一因素，是我们今天的怀疑。", author: "富兰克林·罗斯福", category: "motivation", tags: ["怀疑", "潜力"] },
  { id: 25, text: "逼迫自己，因为没有人会替你去做。", author: "佚名", category: "discipline", tags: ["自我激励", "推动力"] },
  { id: 26, text: "伟大的成就永远不会来自舒适区。", author: "佚名", category: "growth", tags: ["舒适区", "成长"] },
  { id: 27, text: "梦想更大，做更大的事，成为更伟大的人。", author: "佚名", category: "motivation", tags: ["梦想", "行动"] },
  { id: 28, text: "成功是日复一日的小努力的叠加。", author: "罗伯特·科利尔", category: "success", tags: ["一致性", "习惯"] },
  { id: 29, text: "在你感到骄傲之前，不要停下脚步。", author: "佚名", category: "motivation", tags: ["自豪", "努力"] },
  { id: 30, text: "当天赋不努力工作时，努力工作可以击败天赋。", author: "蒂姆·诺特克", category: "discipline", tags: ["努力工作", "天赋"] },
  { id: 31, text: "行动起来，好像你的行为会产生影响。它确实会产生影响。", author: "威廉·詹姆斯", category: "wisdom", tags: ["影响力", "行动"] },
];

const ATOMIC_HABITS_QUOTES: Omit<Quote, 'source'>[] = [
  { id: 101, text: "时间会放大成功与失败之间的差距。每天改进1%，一年后你会进步37倍；每天退步1%，一年后你几乎归零。", author: "詹姆斯·克利尔", category: "growth", tags: ["复利", "微习惯"] },
  { id: 102, text: "你的身份来自你的习惯。每次重复一个行为，你都在为你想成为的那种人投票。", author: "詹姆斯·克利尔", category: "discipline", tags: ["身份", "习惯养成"] },
  { id: 103, text: "目标是赢比赛的方向；系统才是持续进步的方法。", author: "詹姆斯·克利尔", category: "success", tags: ["目标", "系统思维"] },
  { id: 104, text: "最有效的方式不是设定目标，而是专注于你想要成为的那个人。", author: "詹姆斯·克利尔", category: "growth", tags: ["身份改变", "自我认知"] },
  { id: 105, text: "让好习惯变得显而易见、有吸引力、简单易行、令人满足。", author: "詹姆斯·克利尔", category: "discipline", tags: ["行为设计", "四定律"] },
  { id: 106, text: "环境是塑造人类行为的隐形之手。设计你的环境，让它服务于你。", author: "詹姆斯·克利尔", category: "wisdom", tags: ["环境设计", "行为科学"] },
  { id: 107, text: "两分钟法则：任何新习惯的启动时间不应超过两分钟。", author: "詹姆斯·克利尔", category: "discipline", tags: ["两分钟法则", "启动门槛"] },
  { id: 108, text: "永远不要错过两次。错过一次是意外，错过两次就是新习惯的开始。", author: "詹姆斯·克利尔", category: "discipline", tags: ["连续性", "不中断"] },
  { id: 109, text: "习惯是自我提升的复利。就像金钱通过复利增值一样，习惯的效果也会随时间叠加。", author: "詹姆斯·克利尔", category: "growth", tags: ["复利效应", "长期主义"] },
  { id: 110, text: "你需要成为的不是想戒烟的人，而是不吸烟的人。改变身份，而非改变结果。", author: "詹姆斯·克利尔", category: "growth", tags: ["身份转变", "行为改变"] },
];

const NAVAL_RAVIKANT_QUOTES: Omit<Quote, 'source'>[] = [
  { id: 201, text: "财富不是靠赚钱获得的，而是靠成为一个能解决问题的人而获得的。", author: "纳瓦尔·拉维坎特", category: "wisdom", tags: ["财富观", "价值创造"] },
  { id: 202, text: "如果你无法在某个话题上安静地坐上一个小时，说明你对它的理解还不够深。", author: "纳瓦尔·拉维坎特", category: "wisdom", tags: ["深度思考", "专注"] },
  { id: 203, text: "幸福是一种技能，可以通过练习获得。它不是一种情绪状态，而是一种存在方式。", author: "纳瓦尔·拉维坎特", category: "wisdom", tags: ["幸福", "内在平静"] },
  { id: 204, text: "选择比努力更重要。选择正确的工作、正确的伴侣、正确的朋友。", author: "纳瓦尔·拉维坎特", category: "wisdom", tags: ["选择", "决策"] },
  { id: 205, text: "杠杆是你的朋友。用代码和媒体作为杠杆，不需要别人的许可就能放大你的产出。", author: "纳瓦尔·拉维坎特", category: "success", tags: ["杠杆", "代码与媒体"] },
  { id: 206, text: "具体知识是无法被训练的知识，只能在实践中通过解决问题来获取。", author: "纳瓦尔·拉维坎特", category: "growth", tags: ["具体知识", "实践经验"] },
  { id: 207, text: "如果你想在在社会上成功，就要做别人不愿意做的事。阅读别人不读的书，思考别人不思考的问题。", author: "纳瓦尔·拉维坎特", category: "success", tags: ["差异化", "独立思考"] },
  { id: 208, text: "当你在做自己真正喜欢的事情时，竞争就消失了。因为没人能比你做得更好——这是你的游戏。", author: "纳瓦尔·拉维坎特", category: "success", tags: ["热情", "独特性"] },
  { id: 209, text: "学会销售，学会构建。如果你能做到这两点，你就永远不会挨饿。", author: "纳瓦尔·拉维坎特", category: "success", tags: ["技能", "销售与构建"] },
  { id: 210, text: "焦虑源于对未来的想象。如果你完全专注于当下，焦虑就会消失。", author: "纳瓦尔·拉维坎特", category: "wisdom", tags: ["正念", "活在当下"] },
  { id: 211, text: "退休不是停止工作，而是不再为了钱而工作。", author: "纳瓦尔·拉维坎特", category: "wisdom", tags: ["财务自由", "人生哲学"] },
  { id: 212, text: "最好的工作是三种爱好的交集：你擅长的、你喜欢的、社会愿意付费的。", author: "纳瓦尔·拉维坎特", category: "success", tags: ["职业选择", "热爱"] },
];

const PRINCIPLES_QUOTES: Omit<Quote, 'source'>[] = [
  { id: 301, text: "痛苦 + 反思 = 进步。没有反思的痛苦只是受苦。", author: "瑞·达利欧", category: "growth", tags: ["痛苦", "反思"] },
  { id: 302, text: "极度开放意味着真诚地担心自己可能犯错，并积极寻找证据来验证或推翻自己的观点。", author: "瑞·达利欧", category: "wisdom", tags: ["极度开放", "批判性思维"] },
  { id: 303, text: "现实会奖励有原则的人，惩罚没有原则的人。建立自己的原则体系。", author: "瑞·达利欧", category: "discipline", tags: ["原则", "决策框架"] },
  { id: 304, text: "把生活看作一场游戏，你的目标就是不断升级。", author: "瑞·达利欧", category: "growth", tags: ["进化", "成长心态"] },
  { id: 305, text: "要快速学习，就必须承认自己不知道什么。无知比知道更危险。", author: "瑞·达利欧", category: "wisdom", tags: ["谦逊", "学习"] },
  { id: 306, text: "成功的五步流程：设定目标 → 发现问题 → 诊断问题 → 设计方案 → 执行方案。", author: "瑞·达利欧", category: "success", tags: ["方法论", "执行"] },
];

type BookCollection = {
  source: BookSource;
  quotes: Omit<Quote, 'source'>[];
};

const BOOK_COLLECTIONS: BookCollection[] = [
  { source: '经典', quotes: CLASSIC_QUOTES },
  { source: '原子习惯', quotes: ATOMIC_HABITS_QUOTES },
  { source: '纳瓦尔宝典', quotes: NAVAL_RAVIKANT_QUOTES },
  { source: '原则', quotes: PRINCIPLES_QUOTES },
];

export const BUILTIN_QUOTES: Quote[] = BOOK_COLLECTIONS.flatMap(collection =>
  collection.quotes.map(q => ({ ...q, source: collection.source }))
);

export const AVAILABLE_SOURCES: BookSource[] = ['经典', '原子习惯', '纳瓦尔宝典', '原则', '自定义'];

let activeSources: BookSource[] = [...AVAILABLE_SOURCES];
let customQuotesCache: Quote[] = [];
// eslint-disable-next-line @typescript-eslint/no-unused-vars
let customLoaded = false;

function getActiveQuotes(): Quote[] {
  let result: Quote[];
  if (activeSources.includes('自定义') && customQuotesCache.length > 0) {
    result = [...BUILTIN_QUOTES.filter(q => activeSources.includes(q.source)), ...customQuotesCache];
  } else {
    result = BUILTIN_QUOTES.filter(q => activeSources.includes(q.source));
  }
  return result;
}

export function setEnabledSources(sources: BookSource[]): void {
  if (sources.length === 0) return;
  activeSources = [...sources];
  try {
    localStorage.setItem('quote-sources', JSON.stringify(activeSources));
  } catch { /* ignore */ }
}

export function getEnabledSources(): BookSource[] {
  try {
    const saved = localStorage.getItem('quote-sources');
    if (saved) {
      const parsed = JSON.parse(saved) as BookSource[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        activeSources = parsed;
        return parsed;
      }
    }
  } catch { /* ignore */ }
  return activeSources;
}

try {
  const saved = localStorage.getItem('quote-sources');
  if (saved) {
    const parsed = JSON.parse(saved);
    if (Array.isArray(parsed) && parsed.length > 0) activeSources = parsed;
  }
} catch { /* ignore */ }

try {
  const cached = localStorage.getItem('custom-quotes-cache');
  if (cached) {
    customQuotesCache = JSON.parse(cached);
  }
} catch { /* ignore */ }

export function getDailyQuote(): Quote {
  const quotes = getActiveQuotes();
  if (quotes.length === 0) return BUILTIN_QUOTES[0];
  const today = new Date();
  const dayOfYear = Math.floor(
    (today.getTime() - new Date(today.getFullYear(), 0, 0).getTime()) / (1000 * 60 * 60 * 24)
  );
  return quotes[dayOfYear % quotes.length];
}

export function getRandomQuote(): Quote {
  const quotes = getActiveQuotes();
  if (quotes.length === 0) return BUILTIN_QUOTES[0];
  return quotes[Math.floor(Math.random() * quotes.length)];
}

export function getQuotesByCategory(category: Quote['category']): Quote[] {
  return getActiveQuotes().filter(q => q.category === category);
}

export function getQuotesBySource(source: BookSource): Quote[] {
  return getActiveQuotes().filter(q => q.source === source);
}

export function searchQuotes(query: string): Quote[] {
  return getActiveQuotes().filter(q =>
    q.text.includes(query) ||
    q.author.includes(query) ||
    q.tags.some(tag => tag.includes(query)) ||
    q.source.includes(query)
  );
}

export function mergeCustomQuotes(apiQuotes: unknown[]): void {
  customQuotesCache = apiQuotes.map((q: unknown, idx: number) => {
    const r = q as { text?: string; author?: string; category?: string; tags?: string | string[] };
    return {
      id: 10000 + idx,
      text: r.text || '',
      author: r.author || '我',
      category: (r.category || 'motivation') as Quote['category'],
      tags: typeof r.tags === 'string' ? JSON.parse(r.tags || '[]') : (r.tags || []),
      source: '自定义' as BookSource,
    };
  });
  customLoaded = true;
  try {
    localStorage.setItem('custom-quotes-cache', JSON.stringify(customQuotesCache));
  } catch { /* ignore */ }
}

export function addLocalCustomQuote(quote: Omit<Quote, 'id' | 'source'>): Quote {
  const newQuote: Quote = {
    ...quote,
    id: Date.now(),
    source: '自定义',
  };
  customQuotesCache = [...customQuotesCache, newQuote];
  try {
    localStorage.setItem('custom-quotes-cache', JSON.stringify(customQuotesCache));
  } catch { /* ignore */ }
  return newQuote;
}

export function removeLocalCustomQuote(id: number): void {
  customQuotesCache = customQuotesCache.filter(q => q.id !== id);
  try {
    localStorage.setItem('custom-quotes-cache', JSON.stringify(customQuotesCache));
  } catch { /* ignore */ }
}

export function getCustomQuotes(): Quote[] {
  return [...customQuotesCache];
}

export default BUILTIN_QUOTES;
