# G11.2～4 离线验收操作单

依据 [Master Goal §5](../goals/master-goal.md)。这是空表和统计方法，不是验收结果。工具不启动产品、不调模型、不联网、不读应用库，也不替人判断课程内容、题目是否相似或学生是否理解。产品内的学习统计不能替代这份独立记录。

## 1. 准备与保密

从仓库根目录运行，Node.js ≥22.14，无需安装依赖。下例为 Git Bash。先选择本机仓库外、不云同步、仅组织者可访问的目录。`mktemp` 每次建新目录，切勿用生成命令覆盖填好的表。

```bash
umask 077
D=$(mktemp -d "$HOME/g11.XXXXXX") || exit 1
node scripts/acceptance/cli.js retrieval --template > "$D/retrieval.json"
node scripts/acceptance/cli.js study --template > "$D/study.json"
# 用本机离线编辑器填 UTF-8 JSON 后，在同一终端执行
node scripts/acceptance/cli.js retrieval < "$D/retrieval.json"
node scripts/acceptance/cli.js study < "$D/study.json"
# 另行运行纯合成回归，无需上述文件
node --test tests/acceptance.test.js
```

- 输入只走标准输入，输出只到终端。退出码 0 表示生成或计算成功，**不是验收通过**；2 表示输入错误。模板、空样本和缺证据保持「未验」。`null` 或缺字段是未知，`false` 是明确否定，`[]` 是已查且为空；不得用 0 填缺失分数。数字不加引号，时长用非负整秒。`source` 实地用 `field`，演练用 `synthetic`，不得改标签冒充实测。
- 编号仅用指定大写前缀和 3～6 位随机或顺序数字，如 `C001`。不从学号、姓名、联系方式、原始文件名或路径截取，不填身份映射、绝对时间、课程原文、答案、网址、密钥、截图或日志。工具拒绝自由文本、额外字段和重复行号，**不是原始记录脱敏器**。禁止粘贴原始记录。表和小样本汇总均不得入库或外发。
- 一份 `study` 仅对应一名学生、一门课、一次事先约定的范围；不跨人拼接指标。先说明用途、耗时、记录项目、访问人、删除日期和随时退出权。可直接询问：「是否自愿参加本地观察并允许按这些项目匿名记数？可随时停止，不影响成绩。」同意凭据分开保管；拒绝不采集，撤回即停止并按约定删除。无同意的实地记录不输出样本。其余历史按约定期限本地保留，复验另建表。

## 2. G11.2：两门课分开做盲检

1. 管理员建两门以上真实隔离课程。`id=C…`；按题型和资料组织事先划分 `structure=S…`，不是给同类课换编号。`length` 填 `long`/`short`，`usedForDebug` 记录是否调试过主流程，至少一门为 `false`。`coverage` 仅填实际走过的 `text`、`image`、`formula`、`table`、`missing`（刻意缺资料），跨课覆盖五类与长短两类。实际完成导入、限时交卷、生成个人冲刺手册后分别填 `real`、`imported`、`timedExam`、`personalManual`，不以页面可打开代替。
2. **检索前**由独立人员在本机按课准备至少 20 道未见题，包含改写、易混条件和资料缺失；先固定查询、待核结论、可接受依据与判断准则，隔离最终两套盲卷及近似题。封存名单后填 `frozenBeforeRun`，每题用课内唯一 `Q…`，逐项确认 `unseen` 和 `separateFromExams`。未确认的保留，不事后删题。原题、出处与对照表只在本地受控材料中查阅，不进 JSON。
3. 执行者在同一版本和范围下逐题运行本地检索，不开联网和模型，不根据结果改题或择优重跑。按显示顺序把候选段落用 `P…` 编号填入 `ranked`。只要原始顺序，不录关键词或分数。相同页的不同片段用不同编号，同一题不允许重复编号。无结果填 `[]`，未运行填 `null`。
4. 相关性标注员对照预先标准看是否回答该问题；另一名复核者独立回原文看上下文、方向、条件及反例，判断该段能否支持待核结论。互不看对方标签、不用系统分值和模型自评作真值。完成独立性核实才填 `independentRelevance`、`independentSupport`。无法判断或尚有争议留 `null`，请独立人员再裁定。以下仅示意一条**合成**记录，相关但不足以证明结论：

```json
{"id":"Q001","unseen":true,"separateFromExams":true,"ranked":["P001"],"relevance":[{"id":"P001","relevant":true}],"support":[{"id":"P001","supports":false}]}
```

5. 每课单看 `planned / eligible / run`、`excluded / notRun`、`incomplete` 和 `gaps`。只截原序前五，不足五不补位，第六条不递补。比率均给 `numerator / denominator / rate`，零分母为 `null`。

| 输出 | 分子 / 分母 |
|---|---|
| `top5Hit`、`anyFalseRecall` | 至少一段相关、至少一段不相关的题数 / 前五相关性全标的已运行合格题数；一题可同时命中和误召回 |
| `noResult` | 明确返回零段的题数 / 已运行合格题数 |
| `anySupport` | 至少一段支持结论的题数 / 前五支持性全标的已运行合格题数 |
| `falseRecall`、`supported` | 不相关段数 / 已标相关性的段数；支持段数 / 已标支持性的段数。另列 `top5Returned` 和两种缺标数 |

空结果进入题级分母但不贡献命中、支持或误召回，不进入段级分母。两种标注互不代填；缺标时仅展示可算子集。排除、缺测、全无返回段、少于每课 20 道、覆盖不足或独立性未确认时不报齐备。Goal 未给检索准确率通过线，齐备也只提示人工评议。逐课复盘误召回、空结果与相关但不支持的例子，按匿名题号说明边界。

## 3. G11.3～4：一名学生一次完整观察

### 开始前

1. 取得同意后填 `consent`、`sample=A…`、`course=C…`、实际范围 `scope=["U001",…]`（本地范围表的单元编号）。`observedHuman` 仅指旁观到真人亲自操作和作答，`realClock` 仅指未改时钟的真实间隔，`realCourse` 须为真实课程。Agent、模型、固定回放、模拟时间均用合成标签。
2. 独立评估者用未用于教学、检索或盲卷的短测，在学习前按课程量表预定接近零基础的最高分 `nearZeroMax`（低于满分），确认 `frozenCutoff`。填 `pretest` 的 `independent`、实得 `score`、满分 `max` 和评分已定 `final`。超过分界线另组观察，不能事后抬线。
3. 在第一次导入和教学分析前隔离两套独立卷，包括答案、改写、图片和缓存，核实两卷互不重叠 `papersDisjoint`。预定评分规则、时限、及格线。对照本地任务清单扩充 `plan` 的五组 `I…` 编号和同名观测行，编号全表唯一。模板每组一行仅展示格式，不是建议样本量。核心任务应覆盖建课导入、首练、错因、补习换题、续学、模考、冲刺；约定何谓完成。另定同类、迁移、隔日各自的新题与基线，不能一题多算。留一份只读预登记副本，确认 `planFrozen`；结束时人工逐项对照，不能删去未完成项，缺行仍按计划列出。

### 旁观执行

- 从点击开始导入计时，学生从首页自行建课、定范围和目标、开始学习。观察者不导航、不教答案。首次实际打开同时有可回查来源、讲解和可尝试练习的任务时停表。`usability` 中 `activeSec` 主动操作、`waitingSec` 仅后台等待、`otherSec` 其余墙钟互斥相加，重叠时算主动。总计 ≤600 秒才达时间目标。填 `opened / hasSource / hasExplanation / hasPractice`；始终打不开则如实填失败和截至停止的耗时，不造首课时间。
- 请学生用自己的话说出题目求什么并尝试作答，不提供提示词或外部解释。逐项确认 `noPrompt / noOutsideExplanation / understood / attempted`。让其指出真实首错、补课、换未见题，关闭并重启后继续、完成模考、取得个人冲刺材料，记录 `identifiedFirstError / remediated / switchedQuestion / resumedAfterRestart / completedMock / receivedPersonalManual`。没观察到错误则首错未知，不让人故意答错充数。
- `blockers` 记录卡点代码数组：`import/navigation/source/meaning/grading/firstError/remediation/restart/time/exam/manual/other`，确无卡点用 `[]`。`projectOnly` 表示只用本项目备考；逐项记录外援 `outsideHelp`，包括旁人指路、外部讲解或其他 AI。项目内提示另记 `hinted`。外援不能被总体声明抵消。
- 建议三天，每天至多五小时。`studySec` 为累计学习用时（含首次导入等待、计划内休息、补习与练习，最多 54000 秒），不含前测、跨日空档和两场正式限时卷。`cutoffSec` 为自导入起到统计截止的实际连续秒数，含考试和跨日空档。复测各时间也用同一起点，禁止填系统日期。未到期先保留，真实到期再补录。

### 分母与评分

| 组别 | 逐行观察 | 成功口径及阈值 |
|---|---|---|
| `core` | `completed`、`outsideHelp`；实际未完成填 false | 无外援完成 / **全部预定核心任务** ≥90% |
| `first` | `unseen`、`firstAttempt`、`hinted`、`guessed`、`outsideHelp`、`graded`、`correct` | 初次无提示、无外援、非猜测且正确 / 合格同类新题 ≥75% |
| `transfer` | 同上，另核 `changedCondition` 为实质改变条件或方法选择，不是换数字 | 同一独立标准 / 合格迁移题 ≥70% |
| `delayed` | 同上（不要求迁移），另填同考点独立通过的 `baselinePassed`、通过时 `baselineSec`、预定 `dueSec`、实际开始 `startedSec` | 同一独立标准 / 到期后合格复测题 ≥70%；须满足基线 + 86400 ≤ 到期 ≤ 开始 ≤ 截止 |

每题只记第一次，不用订正替换。`graded` 仅在可靠评分已确定时为真；未判别填 `null`，不能把未判当错。提示、外援或猜对留在合格题分母、不进分子。`planned` 为冻结总数，`denominator` 为当前符合条件的题数（核心为计划数），`numerator` 为已确认成功数。`assessed` 和 `assessedRate` 只描述可判子集。`pending`、`missing`、`excluded`、`notDue` 分列待定、缺证据、曝光或重试等排除和未到期。存在任一缺口时完整 `rate` 留空、该组未验，未到期不算失败；不以可判子集代替全组。

### 两场卷与收尾

1. 学生独立按真实规则限时作答。首卷后按失分补习、换新题再做第二卷，绝不展示后卷。每卷记录 `unseen`、`isolatedFromTeaching / isolatedFromTraining / isolatedFromRetrieval`、`outsideHelp`、`realRules`、时限 `limitSec` 和实际 `usedSec`。外泄或超时作废，换新的独立卷重验。
2. 由独立人员按课程评分标准逐步复核，填 `independentReview / courseRubric / final`，实得 `score`、满分 `max` 和实际及格线 `passLine`。仅百分制无另定线时留空默认 60；争取 70 以上，但不以均分、题数或预测替代每卷过线。两场时间合计 `examSec` 与学习用时分列。
3. 运行统计，分别看 `G11_3`、`G11_4`、逐组和逐卷 `status`，先核查 `gaps / missing / invalid / failedSteps`。证据不足为「未验」，证据齐全但未过门槛为「未达标」。各分项状态不能替代整体；「样本达标」只针对这一次观察。失败保留卡点与原分母，修复后换新材料、重新预登记。工具只能核对填表一致性，不能认证同意、真实时钟、封存历史、身份独立或试卷语义隔离，须由现场人员核验。
