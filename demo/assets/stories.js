/**
 * 示例剧本清单与加载器。
 *
 * 剧本文本是独立的 `.cattca` 文件（放在 demo/stories/ 下），
 * 页面通过 fetch 加载；这样示例既能单独运行（CLI），也能在页面上展示，
 * 新增剧本只需要：加一个 .cattca 文件 + 在 CATALOG 里加一条元数据。
 */

/**
 * @typedef {object} StoryMeta
 * @property {string} id 文件名（不含 .cattca）
 * @property {string} title 标题
 * @property {string} tagline 一句话简介
 * @property {string} description 卡片 / 详情描述
 * @property {string} emoji 图标
 * @property {string} tone 主题色（sage | amber | gold | rose | sky）
 * @property {'入门' | '进阶'} level 难度
 * @property {number} minutes 预计阅读分钟
 * @property {number} endings 结局数量
 * @property {string[]} tags 标签
 * @property {string[]} commands 覆盖的核心命令
 * @property {boolean} featured 是否在首页推荐
 */

/** @type {StoryMeta[]} */
export const CATALOG = [
  {
    id: 'tour',
    title: '语法导览',
    tagline: '跟着一只会说话的猫，把 Cattca 的命令走一遍。',
    description:
      '从文本、命令块到变量、条件、循环、选择与输入——用一条互动小径把全部核心语法串起来。第一次接触 Cattca 的话，从这里开始。',
    emoji: '🧭',
    tone: 'sage',
    level: '入门',
    minutes: 4,
    endings: 1,
    tags: ['语法', '导览', '推荐'],
    commands: ['apply', 'let', 'set', 'if', 'label', 'goto', 'input case', 'input text', 'exit'],
    featured: true,
  },
  {
    id: 'cat-cafe',
    title: '深夜猫咖',
    tagline: '零点差十三分，你还不想回家。',
    description:
      '一间开到深夜的猫咖，三只性格各异的猫，和一位话不多的店主。你可以点单、撸猫、聊天，或者推门离开——不同的选择会把你带向不同的结尾。',
    emoji: '🐈',
    tone: 'amber',
    level: '入门',
    minutes: 6,
    endings: 3,
    tags: ['剧情', '选择', '推荐'],
    commands: ['apply', 'let', 'set', 'if', 'label', 'goto', 'input case', 'input text', 'exit'],
    featured: true,
  },
  {
    id: 'sleep',
    title: '再睡五分钟',
    tagline: '闹钟响了，但被子不同意。',
    description:
      '一个关于赖床的短循环。交替出现的选择会一点点消耗你的决心，也会让你看到两种截然不同的早晨。适合用来理解 goto 循环和计数器。',
    emoji: '🛏️',
    tone: 'sky',
    level: '入门',
    minutes: 2,
    endings: 2,
    tags: ['循环', '计数'],
    commands: ['apply', 'let', 'set', 'if', 'label', 'goto', 'input case', 'exit'],
    featured: false,
  },
  {
    id: 'door',
    title: '那扇门',
    tagline: '它没有锁，但好像不太愿意被推开。',
    description:
      '反复推一扇门，看看它每一次的反应有什么不同。短小的例子里藏着 if 与计数的组合——也是演示「多次尝试」这一经典结构的样本。',
    emoji: '🚪',
    tone: 'gold',
    level: '入门',
    minutes: 2,
    endings: 2,
    tags: ['条件', '分支'],
    commands: ['apply', 'let', 'set', 'if', 'label', 'goto', 'input case', 'exit'],
    featured: false,
  },
  {
    id: 'signal',
    title: '深空回响',
    tagline: '三短、三长、三短。这一次，有人在等你回应。',
    description:
      '你是深空监听站的值班员，耳机里传来一段重复的脉冲。记录、回应，还是关闭设备？信任与循环次数会把故事推向四个不同的结局。',
    emoji: '📡',
    tone: 'sky',
    level: '进阶',
    minutes: 5,
    endings: 4,
    tags: ['科幻', '分支', '推荐'],
    commands: ['apply', 'log', 'let', 'set', 'if', 'label', 'goto', 'input case', 'exit'],
    featured: true,
  },
  {
    id: 'dice',
    title: '骰子酒馆',
    tagline: '十枚铜币，一枚骰子，和六个回合的好运气。',
    description:
      '用变量记录金币、用 Math.random() 掷骰子、用 goto 做游戏循环。押大还是押小？见好就收，还是把最后一枚铜币也押上？',
    emoji: '🎲',
    tone: 'gold',
    level: '进阶',
    minutes: 4,
    endings: 4,
    tags: ['表达式', '随机', '循环'],
    commands: ['apply', 'log', 'let', 'set', 'if', 'label', 'goto', 'input case', 'exit'],
    featured: false,
  },
  {
    id: 'hello',
    title: '风铃与小店',
    tagline: '一分钟的迷你试玩：风铃、橘猫、一杯热可可。',
    description:
      '首页上的迷你故事。只有两条分支，却包含了 Cattca 最常用的几个命令，适合用来确认「原来这么简单」。',
    emoji: '🐾',
    tone: 'rose',
    level: '入门',
    minutes: 1,
    endings: 2,
    tags: ['迷你', '试玩'],
    commands: ['apply', 'let', 'set', 'label', 'goto', 'if', 'input case', 'exit'],
    featured: false,
  },
];

/** 已加载的剧本源码缓存。 @type {Map<string, string>} */
const sourceCache = new Map();

/**
 * 按 id 查元数据。
 * @param {string} id
 * @returns {StoryMeta | null}
 */
export function getStory(id) {
  return CATALOG.find((story) => story.id === id) ?? null;
}

/**
 * 加载一个剧本的源码（带缓存）。
 * @param {string} id
 * @returns {Promise<string>}
 */
export async function loadStorySource(id) {
  const story = getStory(id);
  if (!story) throw new Error(`未知剧本：${id}`);
  const cached = sourceCache.get(id);
  if (cached != null) return cached;

  const url = new URL(`../stories/${story.id}.cattca`, import.meta.url);
  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok) {
    throw new Error(`读取剧本失败（HTTP ${response.status}）：${url.pathname}`);
  }
  const source = await response.text();
  sourceCache.set(id, source);
  return source;
}

/** 首页推荐剧本。 @returns {StoryMeta[]} */
export function featuredStories() {
  return CATALOG.filter((story) => story.featured);
}

/** 全部标签（去重，保持出现顺序）。 @returns {string[]} */
export function allTags() {
  const seen = new Set();
  for (const story of CATALOG) {
    for (const tag of story.tags) seen.add(tag);
  }
  return [...seen];
}
