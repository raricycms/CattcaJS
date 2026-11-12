/**
 * Cattca Playground · 引导教程内容
 *
 * 纯数据模块：不 import 任何东西，也不接触 window / document / localStorage，
 * 因此 Node（测试）与浏览器（页面）都能直接 `import`。
 *
 * 数据结构：
 *   CHAPTERS[]            —— 8 章教程内容
 *     .id                 —— 'ch-1' … 'ch-8'
 *     .number             —— 章节序号（1 起）
 *     .title / .subtitle  —— 标题与一句话简介
 *     .minutes            —— 预计阅读分钟数
 *     .body               —— 本章讲解 HTML（可信静态内容，可含 <p>/<ul>/<code>/<strong>）
 *     .snippets[]         —— 可运行片段：{ id, title, source, note }
 *     .exercise           —— 练习题：{ id, prompt, hint, starter, check }
 *     .takeaway           —— 本章要点
 *   TOTAL_CHAPTERS        —— 章节总数
 *
 * `snippets[].source` 与 `exercise.starter` 都是真实可运行的 Cattca 源码，
 * 会由测试与页面播放器实际执行。
 */

export const CHAPTERS = [
  /* ====================================================================== */
  {
    id: 'ch-1',
    number: 1,
    title: '从一个 apply 开始',
    subtitle: '认识这门语言最基础的一对搭档：文本和命令块。',
    minutes: 2,
    body: `<p>你面前坐着一只黑白相间的猫。它把尾巴盘好，抬眼看你：「我是向导猫，编号 404。这门语言叫 <strong>Cattca</strong>——用来写能读的故事。」</p>
<p>Cattca 剧本里只有两种东西：<strong>文本</strong>和<strong>命令块</strong>。文本会原样出现在读者眼前；命令块以 <code>&lt;/</code> 打开、以 <code>/&gt;</code> 收尾，里面的命令负责让故事动起来。命令块可以独占一行，也可以夹在一句话中间。</p>
<p>最该先认识的命令是 <code>apply</code>：它把后面表达式的值放进正文。字符串要用引号包起来——<code>&lt;/apply "你好，Cattca！"/&gt;</code> 会原样输出「你好，Cattca！」。</p>
<p class="tut-note">Cattca 不会自动排版。文字怎么写，读者就怎么看到；命令块只负责「算出某个值」或「改变接下来走哪条路」。</p>`,
    snippets: [
      {
        id: 'ch-1-s1',
        title: '第一声招呼',
        source: `</apply "你好，Cattca！"/>`,
        note: '一条 apply，一句字符串：运行后正文里会出现这句话。',
      },
      {
        id: 'ch-1-s2',
        title: '文本与命令块一起出现',
        source: `你好，Cattca！
</apply "这句话来自命令块。"/>`,
        note: '命令块之外的文字原样输出；命令块里的 apply 把值插进正文。',
      },
    ],
    exercise: {
      id: 'ch-1-e1',
      prompt: '把页面上的「晚安」换成「早安」——让读者一打开就收到清晨的问候。',
      hint: '只需要改 apply 后面引号里的内容：把「晚安」写成「早安」。引号和结尾的 /&gt; 都不要动。',
      starter: `</apply "晚安"/>`,
      check: { type: 'output-includes', values: ['早安'] },
    },
    takeaway: '文本原样出现；`</ … />` 里的命令会让故事动起来，先从 `apply` 开始。',
  },

  /* ====================================================================== */
  {
    id: 'ch-2',
    number: 2,
    title: '文本与命令块',
    subtitle: '命令块怎么开、怎么关，多条命令怎么排。',
    minutes: 3,
    body: `<p>向导猫在纸上画了一道门：「<code>&lt;/</code> 是开门，<code>/&gt;</code> 是关门。门里是命令，门外是文本。读者看到的东西，全来自门外的字，以及命令算出来的值。」</p>
<p>一个命令块里可以站很多条命令，用分号 <code>;</code> 隔开。换行只是写给写作者看的——解释器只认分号。字符串里的分号、冒号、<code>-&gt;</code> 都是安全的，不会被切开。</p>
<ul>
<li>文本：原样输出，空行和缩进都会保留。</li>
<li>命令块：<code>&lt;/</code> 与 <code>/&gt;</code> 之间写命令，多条用 <code>;</code> 分隔；末尾的分号可写可不写。</li>
<li>关闭命令块 <code>/&gt;</code> 后面紧跟的那个换行会被自动吃掉，所以命令块独占一行时不会多出空行。</li>
</ul>
<p><code>apply</code> 输出的是<strong>表达式的结果</strong>：<code>apply 3 + 4</code> 得到 <code>7</code>。但它不会替你换行——紧接着的文本会直接贴在结果后面。想让结果单独占一行，就在字符串里写 <code>\\n</code>，或者把命令块放到行尾。</p>
<p class="tut-note">记住这个分工：<strong>文本负责画面，命令块负责动作</strong>。后面的每一章，都是往这个组合里加一种新的动作。</p>`,
    snippets: [
      {
        id: 'ch-2-s1',
        title: '一个命令块，三条命令',
        source: `</let a = 3; let b = 4; apply a + b/>`,
        note: '分号隔开命令，最后的 apply 输出 7。',
      },
      {
        id: 'ch-2-s2',
        title: 'apply 不会自动换行',
        source: `向导猫摊开爪子。
</apply "（爪子在空中停了一秒。）\\n"/>
它又放下了爪子。`,
        note: '字符串里的 \\n 负责换行。把 \\n 去掉，apply 的输出就会紧紧贴住下一段文字。',
      },
    ],
    exercise: {
      id: 'ch-2-e1',
      prompt: '让页面输出 3 + 4 的结果：一个数字 7，而不是「3 + 4」这几个字符。',
      hint: 'apply 后面直接写算式 3 + 4，不要加引号。加了引号它就只是一段字符串，不会被计算。',
      starter: `</apply "3 + 4"/>`,
      check: {
        type: 'all',
        checks: [
          { type: 'command-used', prefix: 'apply ' },
          { type: 'output-includes', values: ['7'] },
        ],
      },
    },
    takeaway: '文本原样输出，命令块以 `</` 开门、`/>` 关门，多条命令用 `;` 隔开；`apply` 输出表达式，不负责换行。',
  },

  /* ====================================================================== */
  {
    id: 'ch-3',
    number: 3,
    title: '变量：let 与 set',
    subtitle: '让故事记住一件事，并且允许它改变。',
    minutes: 3,
    body: `<p>向导猫从口袋里掏出一枚贝壳：「故事需要记忆。Cattca 用变量记住事情：<code>let</code> 是第一次安排，<code>set</code> 是之后每一次改写。」</p>
<p><code>let 名字 = 值</code> 声明并赋值；只写 <code>let 名字</code> 也能声明，初值是 <code>null</code>。之后想改值，必须用 <code>set</code>，而且只能改已经声明过的变量——写错名字会立刻报错，而不是悄悄造出一个新变量。</p>
<p>变量名可以是中文，比如 <code>小鱼干</code>、<code>睡觉次数</code>。声明之后，表达式里直接写名字就行：<code>小鱼干 + 2</code>、<code>小鱼干 &gt; 3</code>。数字、字符串、<code>true</code> / <code>false</code> 都能存。</p>
<p class="tut-note">用故事里的名词当变量名不是玩具——几个月后回来读，「小鱼干」比「a」更容易想起来是什么。</p>`,
    snippets: [
      {
        id: 'ch-3-s1',
        title: '贝壳变小鱼干',
        source: `</let 小鱼干 = 3;/>向导猫口袋里有 </apply 小鱼干;/> 条小鱼干。
</set 小鱼干 = 小鱼干 + 2;/>它抖了抖口袋，变成了 </apply 小鱼干;/> 条。`,
        note: 'let 声明，set 改写，apply 读出——变量就这样活了起来。',
      },
      {
        id: 'ch-3-s2',
        title: '中文变量名也算数',
        source: `</let 睡觉次数 = 0; set 睡觉次数 = 睡觉次数 + 1; set 睡觉次数 = 睡觉次数 + 1; apply ( "已经睡了 " + 睡觉次数 + " 次。" )/>`,
        note: '中文变量名用起来像自然语言；表达式里直接写名字即可。',
      },
    ],
    exercise: {
      id: 'ch-3-e1',
      prompt: '向导猫的口袋里现在有 41 条小鱼干。用 let 和 set 让页面输出 42。',
      hint: '把 + 1 改成 + 2，或者把起始的 40 改成 41——只改一个数字就够了。',
      starter: `</let 小鱼干 = 40;
set 小鱼干 = 小鱼干 + 1;
apply 小鱼干/>`,
      check: {
        type: 'all',
        checks: [
          { type: 'command-used', prefix: 'let ' },
          { type: 'output-includes', values: ['42'] },
        ],
      },
    },
    takeaway: '`let` 声明，`set` 改写，表达式里直接写变量名；中文也是合法的变量名。',
  },

  /* ====================================================================== */
  {
    id: 'ch-4',
    number: 4,
    title: '条件：if',
    subtitle: '在某个地方拐个弯——没有 else 也够用。',
    minutes: 3,
    body: `<p>向导猫把一张写着「75」的卡片推过来：「故事不能总是一条直线。有些地方，它得看情况拐弯。」<code>if</code> 就是那个「如果」。</p>
<p>语法是 <code>if 条件 -&gt; 一条命令</code>。条件为真，就执行箭头后面那一条命令；为假，整条跳过，后面的照常执行。比较用 <code>&gt;</code>、<code>&lt;</code>、<code>&gt;=</code>、<code>&lt;=</code>、<code>==</code>、<code>!=</code>。</p>
<p>有两个地方要注意。第一，箭头后面只能跟<strong>一条</strong>命令；想执行多条，就把它包进 <code>goto</code> 跳过去的一段。第二，Cattca <strong>没有 else</strong>：想要相反的分支，就再写一个条件相反的 <code>if</code>，或者用 <code>goto</code> 分流。</p>
<p class="tut-note">if 只是命令，不是「代码块」。在同一个命令块里写 <code>if … -&gt; apply "A"; apply "B"</code> 时，那个 <code>apply "B"</code> 是另一条独立命令，永远会执行——它并没有被 if 管住。</p>`,
    snippets: [
      {
        id: 'ch-4-s1',
        title: '一次判断',
        source: `向导猫检查了一下口袋。
</let 小鱼干 = 5;/>
</if 小鱼干 >= 5 -> apply "它满意地眯起眼睛。"/>
</if 小鱼干 < 5 -> apply "它看起来不太满意。"/>`,
        note: '两条 if 合起来，就是一个 if / else。',
      },
      {
        id: 'ch-4-s2',
        title: '分数与通过',
        source: `</let 分数 = 58;/>
</if 分数 >= 60 -> apply "通过"/>
</if 分数 < 60 -> apply "还没到 60 分，再来一次。"/>`,
        note: '把 58 改成 75，输出的就是另一句话了——到练习里自己改改看。',
      },
    ],
    exercise: {
      id: 'ch-4-e1',
      prompt: '分数是 75。加一个 if：分数 ≥ 60 时输出「通过」；为低于 60 的情况再写一个 if。',
      hint: '比较用 >=：`if 分数 >= 60 -> apply "通过"`。箭头后面只能跟一条命令；真假两个方向各写一个 if。',
      starter: `</let 分数 = 75;/>
现在的分数是 </apply 分数;/>。`,
      check: {
        type: 'all',
        checks: [
          { type: 'command-used', prefix: 'if ' },
          { type: 'output-includes', values: ['通过'] },
        ],
      },
    },
    takeaway: '`if 条件 -> 一条命令`；没有 else，用第二个 if 或 goto 补出相反的分支。',
  },

  /* ====================================================================== */
  {
    id: 'ch-5',
    number: 5,
    title: '跳转：label 与 goto',
    subtitle: '把执行位置跳来跳去，顺便学会别绕死自己。',
    minutes: 4,
    body: `<p>向导猫站起来，绕着桌子走了一圈：「前面的命令都只会往前走。要讲故事里的回环，得让指针学会回头。」</p>
<p><code>label 名字</code> 在剧本里插一个路标；<code>goto 名字</code> 把执行位置跳到路标处——注意，是从路标的<strong>下一行</strong>继续，不是从路标本身。标签名可以加引号，也可以不加；同名标签以最后出现的为准。</p>
<p>一个 <code>label</code> 加一个 <code>goto</code>，就是循环。循环里一定要有出口：计数器加上 <code>if</code>，够数了就 <code>exit</code>；否则指针会一直转下去。播放器有步数保护，转太多圈会替你按下暂停——但那是安全网，不是语法的一部分。</p>
<ul>
<li>常见骨架：<code>let 次数 = 0</code> → <code>label 数数</code> → 做一件事 → <code>set 次数 = 次数 + 1</code> → <code>if 次数 &lt; 3 -&gt; goto 数数</code> → <code>exit</code>。</li>
<li>goto 一个不存在的标签只会写一条日志，不会中断程序——静默出错往往比报错更难查，拼写要小心。</li>
</ul>
<p class="tut-note">写循环的顺序：先想清楚「什么时候停」，再写「怎么回去」。先写出 exit 的条件，比在死循环里找出口容易得多。</p>`,
    snippets: [
      {
        id: 'ch-5-s1',
        title: '数到三',
        source: `</let 次数 = 0;/>
</label 数数/>
</set 次数 = 次数 + 1;/>第 </apply 次数;/> 次
</if 次数 < 3 -> goto 数数;/>
</exit/>
数完了。`,
        note: '循环三次之后 exit，所以最后那句「数完了。」永远不会输出。',
      },
      {
        id: 'ch-5-s2',
        title: '先跳过去，再回来',
        source: `起点。
</goto 后面/>
这一行被跳过了。
</label 后面/>
终点。`,
        note: 'goto 跳到 label 的下一行继续，所以中间那句不会出现。',
      },
    ],
    exercise: {
      id: 'ch-5-e1',
      prompt:
        '这段故事只有一句 goto，没有真正的循环，也没有出口。用 label + goto + if 让它数到 3 次后 exit，页面上依次出现「第 1 次」「第 2 次」「第 3 次」。',
      hint: '在「第 … 次」后面加一句 `if 次数 >= 3 -> exit`，再补一句 `goto 开始数` 让指针回去。顺序是：先检查出口，再回头。',
      starter: `</let 次数 = 0;/>
</goto 开始数/>
</apply "（这一行被跳过了）"/>
</label 开始数/>
</set 次数 = 次数 + 1;/>
第 </apply 次数;/> 次`,
      check: {
        type: 'all',
        checks: [
          { type: 'no-error' },
          { type: 'output-includes', values: ['第 1 次', '第 2 次', '第 3 次'] },
          { type: 'output-excludes', values: ['第 4 次'] },
          { type: 'command-used', prefix: 'goto ' },
          { type: 'command-used', prefix: 'exit' },
        ],
      },
    },
    takeaway: '`label` 插路标，`goto` 跳过去；循环一定要有出口——计数器 + if + exit。',
  },

  /* ====================================================================== */
  {
    id: 'ch-6',
    number: 6,
    title: '选择：input case',
    subtitle: '把「接下来怎么办」交到读者手里。',
    minutes: 4,
    body: `<p>向导猫把几张牌在桌上排开：「读者也想说话。<code>input case</code> 把一组选项摆出来，读者点哪一个，程序就执行那条选项后面的命令。」</p>
<p>语法长这样：<code>input case 变量名: '选项文本' -&gt; 一条命令 : '选项文本' -&gt; 一条命令</code>。冒号切分选项，<code>-&gt;</code> 后面跟这个选项对应的命令。变量名可以省略；写了就会把选中的文本存进变量。</p>
<p>每个选项后面只能跟<strong>一条</strong>命令。所以真实写法几乎总是「选项 → <code>goto</code> 某个分支」，分支里再用 <code>label</code> 收拢。选项文本建议加引号；字符串里的冒号是安全的，不会被当成分隔符。</p>
<p class="tut-note">选项后面那「一条命令」也可以是 apply 或 set——不过当分支超过一句话时，goto + label 会让剧本好读得多。</p>`,
    snippets: [
      {
        id: 'ch-6-s1',
        title: '两条路',
        source: `</let 选择;/>
你要怎么做？
</input case 选择:
  '继续睡' -> goto 睡:
  '起床' -> goto 起;
/>
</label 睡/>
你翻了个身，又睡着了。
</exit/>
</label 起/>
你坐起来，窗外有鸟叫。
</exit/>`,
        note: '选中项存进变量「选择」；每个选项 goto 到自己的分支，分支各自收尾。',
      },
      {
        id: 'ch-6-s2',
        title: '选项的最后一条命令',
        source: `</let 选择;/>
</input case 选择:
  '小鱼干' -> apply "你选了小鱼干。\\n"
  : '猫薄荷' -> apply "你选了猫薄荷。\\n";
/>
你选的是：</apply 选择;/>`,
        note: '选项后面也可以只是 apply；选中的文本已经存进变量了。',
      },
    ],
    exercise: {
      id: 'ch-6-e1',
      prompt:
        '下面的故事有两个选项：继续睡、起床。给它加上第三个选项「出门」，让三条路都能走到各自的结尾，运行时不会报错。',
      hint: "在 input case 里照葫芦画瓢加一行：`: '出门' -> goto 出门`，再补一个 `</label 出门/>`、一段这个选择的结尾和 `</exit/>`。选项之间用冒号分隔。",
      starter: `</let 选择;/>
你要怎么做？
</input case 选择:
  '继续睡' -> goto 睡:
  '起床' -> goto 起;
/>
</label 睡/>
你翻了个身，又睡着了。
</exit/>
</label 起/>
你坐起来，窗外有鸟叫。
</exit/>`,
      check: {
        type: 'all',
        checks: [
          { type: 'min-options', count: 3 },
          { type: 'no-error' },
        ],
      },
    },
    takeaway: '`input case` 把选项交给读者；每个选项只能跟一条命令，所以用 goto 把选择送进各自的分支。',
  },

  /* ====================================================================== */
  {
    id: 'ch-7',
    number: 7,
    title: '文本输入：input text',
    subtitle: '让读者把自己的名字写进故事。',
    minutes: 3,
    body: `<p>向导猫推过来一支笔：「有时候选项不够，读者想说的话得自己写。<code>input text 变量名</code> 会停下来，等读者输入一行文字，把它存进变量。」</p>
<p>用之前必须先 <code>let</code> 声明这个变量，否则解释器会报「变量未声明」。输入的内容永远是字符串；想把它拼进正文，用 <code>+</code> 连接，或者直接把 <code>apply</code> 放在文字中间。</p>
<p>中文、空格、标点都会原样保存；空输入也可以，变量会变成空字符串——写文案时记得给「读者什么都没填」留个体面的说法。</p>
<p class="tut-note">拼接的坑：如果表达式以字符串开头、又以字符串结尾（例如 <code>"你好，" + 名字 + "。"</code>），解释器会把它当成一整段字符串字面量。用括号把整个表达式包起来——<code>apply ( "你好，" + 名字 + "。" )</code>——才会真的做拼接。</p>`,
    snippets: [
      {
        id: 'ch-7-s1',
        title: '问名字',
        source: `</let 名字; input text 名字; apply ( "你好，" + 名字 + "。" )/>`,
        note: '先 let 声明，再 input text 读取；运行时播放器会弹出输入框。',
      },
      {
        id: 'ch-7-s2',
        title: '输入之后再做判断',
        source: `</let 名字; input text 名字;/>
</if 名字 == "小猫" -> apply "原来是向导猫本人。"/>
</if 名字 != "小猫" -> apply ( "你好，" + 名字 + "。" )/>`,
        note: '输入的内容会存进变量，可以像其他变量一样参与条件判断。',
      },
    ],
    exercise: {
      id: 'ch-7-e1',
      prompt: '先让读者输入名字，再把名字拼进问候里。检查器会输入「小猫」，所以页面上应该出现「你好，小猫」。',
      hint: '用 apply 把输入的内容放进正文，例如写成 `你好，</apply 名字;/>。`；也可以写 `apply ( "你好，" + 名字 + "。" )`，注意字符串开头的括号。',
      starter: `</let 名字;/>
请告诉我你的名字：
</input text 名字;/>
你好，读者。`,
      check: {
        type: 'all',
        checks: [
          { type: 'input-output', input: '小猫', values: ['你好，小猫'] },
          { type: 'command-used', prefix: 'input text' },
        ],
      },
    },
    takeaway: '`input text` 先 let 声明，读者输入的内容会存进变量，和 apply 拼起来就是对话。',
  },

  /* ====================================================================== */
  {
    id: 'ch-8',
    number: 8,
    title: '综合练习：两个结局',
    subtitle: '把学过的命令拼成一个真正的小故事。',
    minutes: 4,
    body: `<p>向导猫站起来，把桌上的纸推到你面前：「路标、选择、条件、输入、退出——单看都简单，合起来才像故事。」</p>
<p>一个够用的骨架是：开头交代情境 → <code>input case</code> 把选择交给读者 → 每个选项 <code>goto</code> 到自己的分支 → 分支里各写一个结尾，然后 <code>exit</code>。想让故事再复杂一点，就在分支里再放一个 <code>input case</code>。</p>
<p>检查器会用几组不同的选择策略各跑一遍，收集不同的结尾。两个结局不是「同一句话换了措辞」，而是读者真的走到了不同的地方；它看的是输出结尾的文字，所以每条分支都要写出自己的收尾。</p>
<p class="tut-note">别急着写长。三五行开头、一次选择、两个不同的收尾，已经是一个完整的故事；把它拿去工坊，你可以继续给它加分支。</p>`,
    snippets: [
      {
        id: 'ch-8-s1',
        title: '完整骨架',
        source: `你站在猫咖门口，风把门上的铃铛吹响了。
</let 选择;/>
要推门进去吗？
</input case 选择:
  '推门进去' -> goto 进店:
  '转身离开' -> goto 离开;
/>
</label 进店/>
门铃响了一声，橘猫抬起头看你。
</exit/>
</label 离开/>
你转身走进夜色，铃铛在身后轻轻响了一下。
</exit/>`,
        note: '选择 → 分支 → exit，这是最常见的故事骨架；两个选项通向两个结尾。',
      },
    ],
    exercise: {
      id: 'ch-8-e1',
      prompt:
        '下面是一个能玩的小骨架：读者选「推门进去」或「转身离开」，最后都走到同一个结尾。给它加一条真正的分支，让故事有 2 个不同的结局。',
      hint: '把其中一个选项 goto 到一个新的 label，在那里写这个选择专属的结尾，再 exit。检查器会用不同选择策略各跑一遍，收集到的不同结尾要 ≥ 2 个。',
      starter: `你站在猫咖门口，风把门上的铃铛吹响了。
</let 选择;/>
要推门进去吗？
</input case 选择:
  '推门进去' -> goto 结尾:
  '转身离开' -> goto 结尾;
/>
</label 结尾/>
你后来常常想起那扇门。
</exit/>`,
      check: {
        type: 'all',
        checks: [
          { type: 'no-error' },
          { type: 'multiple-endings', min: 2 },
          { type: 'command-used', prefix: 'input case' },
        ],
      },
    },
    takeaway: '把 `input case`、`label`/`goto`、`if`、`exit` 拼起来，就是一个小而完整的故事。',
  },
];

/** 教程总章数（页面与测试都从这里取，避免写死数字）。 */
export const TOTAL_CHAPTERS = CHAPTERS.length;
