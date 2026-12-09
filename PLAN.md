# PLAN: 提高交易分类准确率

## 背景

当前流程：`Payee + Memo + Tran Type` 拼成文本 → `all-MiniLM-L6-v2` 句向量 → 每家银行一个 LogisticRegression（ONNX）→ 类别。

用 2025-10 ~ 2026-10 的 ASB / ANZ 数据（labeller 输出）分析得到的结论：

| 发现 | ASB | ANZ |
|---|---|---|
| 银行交易数 | 1279 | 427 |
| 转账行（训练时被丢弃，线上却会被硬分一个类别） | 153（12%） | 36（8%） |
| 因账本日期差 1–3 天而匹配失败 | 3 | 39（9%） |
| 同日同金额且类别不同的冲突 | 0 | 0 |
| 类别数 / 其中样本 < 10 的 | 38 / 17 | 25 / 20 |
| 时间切分（测试 2026-09~10）：商户在历史中出现过 | 69% | 57% |
| 上述已知商户按历史多数类别查表的准确率 | 92% | 100% |

其他问题：

- 类别分隔符：MoneyWiz 现在导出 `►`，但导入使用 `>`（已确认），线上模型输出的也是 `>`。
- 标签噪音：`Refund` / `Refund ► Other`、`Refund ►  Groceries`（双空格）、`Donation` / `Social/Gift/Donation`、`Bills > Gas, Bills > Electricity` / `Bills > Electricity, Bills > Gas` 等。
- `categorizer.ts` 取概率时 `slice` 少取最后一个类别（bug）。
- 句向量 + 一两千条数据，对**没见过的商户**基本无能为力，而这正是查表覆盖不到的部分。
- 转账识别：ANZ 转账行的 Payee 中常含对方账号（79 行中 45 行）；ASB 转账行中没有账号，只能靠文本识别。去掉数字后，ASB 一半的转账文本对应不止一个账户。
- `index.ts` 把上传文件写到相对路径 `uploads/`，解析失败时文件不会被删除。
- 银行流水解析在 labeller 和 categorizer 中各有一份实现，商户名提取规则也重复，而且**已经不一致**：
  - ASB：两边都用 xlsx 读取，但 categorizer 不做日期规范化（输出 `3/23/26`），labeller 输出 `2026/03/23`。
  - ANZ：categorizer 直接按逗号切分，不处理引号；labeller 用 xlsx 加日期补丁。
  - Kiwibank：两边的字段映射一致。
- 账号位置（2026-11-12 检查 ANZ、Kiwibank 样本）：ASB 在文件头；ANZ 只在文件名开头（`<账号>_Transactions_<起>_<止>.csv`），内容里没有；Kiwibank 文件名开头（`<账号>_<起>_<止>.csv`）和每行的 `Account number` 列都有，另有 `Other Party Account Number`（样本 46 行中 45 行有值）。两份样本的表头都与现有解析器一致；ANZ 样本没有带引号的字段。
  
  两边结果不一致会导致训练数据与线上推断的商户键对不上，且不会报错。
- 利息：银行每月结算利息，流水里有利息行，但你过去没有逐笔记录，而是在 MoneyWiz 里不定期手动调整余额。决定（2026-11-16）：以后利息随流水导入，类别为 `Interest`，不再手动调整余额（否则会重复计算）。利息的预扣税（RWT）同样随流水导入，类别为 `Taxes`。两者由固定规则直接判定（设计决定 19，2026-11-23 决定，取代原来“前几次作为待确认、之后由查表命中”的做法：全账户数据里每个储蓄账户每月都有一对，约 250 行，ANZ 的这两种行 `Payee`、`Memo` 里都没有可用的文字，查表也不可靠）。过去的利息行在账本中没有对应记录，labeller 中算作未匹配，不进入训练数据；过去的手动调整在流水中也没有对应，同样被忽略：labeller 不用既无类别也非转账的账本行匹配（否则可能和某行利息碰巧对上，得到空标签）。
- 金融数据散落在 `packages/js-bank-statement-labeller/files/` 和 `packages/transaction-modeller/notebooks/data/` 等多处。
- 账户（MoneyWiz 名称）：
  | 银行 | 账户（每月上传流水） |
  |---|---|
  | ASB | ASB Functor Limited、ASB Budget、ASB GST、ASB Pool |
  | ANZ | ANZ go、ANZ budget、ANZ regular income |
  | Kiwibank | Kiwibank free-up、Kiwibank saving、Kiwibank reserver、Kiwibank Offset |

  投资平台 Investnow、Investnow - Functor、Interactive Broker - Functor Limited，以及不常用的自有账户 Jing KiwiSaver、KiwiSaver、Westpac everyday（2025-01 以来各只有 1~3 笔转账），只作为转账对象，不上传流水。同一银行内、不同银行之间都有互相转账。
- 账户有对公也有对私。例如 `ASB Functor Limited` 是公司账户，但也有个人消费（一年里 `Dining/Eating Out` 277 笔、`Groceries` 181 笔，`Company cost` 176 笔）。同一商户在不同账户里的类别可能不同，而“是否公司开销”只看商户名判断不出来。
- 目前每个账户单独生成一个 CSV 导入 MoneyWiz，转账在导入后手动修改。
- MoneyWiz 导入测试（2026-11-12 ~ 11-16，虚构数据，临时账户）的全部结论记在 `AGENTS.md` 的“MoneyWiz CSV import”。本计划依赖其中这几条：
  - 转账两边日期不同时会重复记账 → 转账只输出转出一边（设计决定 16）。
  - `Description` 能导入 → 用于待确认（设计决定 11）。
  - 导入时按日期 + 金额**一对一**检测重复，转账也能识别，同一天多笔相同交易不会被误判 → 同一账户的重叠上传交给 MoneyWiz 处理，categorizer 不记录导入过什么（设计决定 18）。
  - 重复行选 Clear & Reconcile 时不更新已有交易的类别 → 待确认交易只能在 MoneyWiz 里修改，重新导入修不了。

## 目标

1. 转账不再被分到消费类别，而是填入 MoneyWiz 的 `Transfers` 列；拿不准的转账标为待确认。
2. 已知商户直接查历史，准确率接近查表上限。
3. 新商户由自训练 ONNX 和本地 LLM（Ollama `qwen3.6:35b`，与 categorizer 在同一台电脑）一起判断：两者一致，或 ONNX 有把握而 LLM 没有提出别的有把握的答案，才采用；否则待确认，附上两者的建议（2026-11-24 改，原为 LLM 主分类、ONNX 兜底，见阶段 4 评估结果）。
4. 拿不准的交易明确标为“待确认”，而不是硬猜。
5. 有一个可重复运行的评估脚本，每次改动都能用数字比较。
6. **随时处理、一次导入**：任何时候上传一个或多个账户、任意日期范围的流水，生成**一个** CSV，在 MoneyWiz 导入一次；账户间转账不重复、不需要手动修改，两边分在不同批次上传也一样；与已导入的交易重叠也没关系（由 MoneyWiz 的重复检测处理）。

不在本计划范围：投资平台的流水解析；合并多家银行训练 ONNX；工具链迁移（见“工具链”）。

## 总体设计

### 分层分类

```mermaid
flowchart TD
  T["一笔交易"] --> B{"0. 利息或预扣税？"}
  B -->|是| BC["Interest / Taxes"]
  B -->|否| R{"1. 账户规则<br/>命中几个账户？"}
  R -->|恰好 1 个| TR["Transfers = 对方账户"]
  R -->|多个| Q
  R -->|0 个| H{"2. 历史查表"}
  H -->|转账，对方账户一致| TR
  H -->|转账，对方账户不确定| Q
  H -->|消费类别，一致性达到阈值| HC["历史类别"]
  H -->|见过但不一致| Q
  H -->|没见过| G{"Tran Type<br/>只会是转账？"}
  G -->|是| Q
  G -->|否| M["3. ONNX 和 Ollama<br/>（Ollama 配置了才问）"]
  M -->|一致，或 ONNX 有把握且 LLM 没有不同的有把握答案| MC["预测类别"]
  M -->|有把握地不一致 / 都没把握 / 都失败| Q["4. 待确认<br/>附上两者的建议"]
  TR --> PAIR["5. 转账输出<br/>只输出转出一边"]
```

每笔交易的结果都带上来源（`source`: `bank-rule` / `account-rule` / `history` / `llm` / `onnx` / `review`），评估和排查都依赖它。**被判断为转账的交易绝不进入第 3 层**：分类器的类别列表里没有转账。

### 关键设计决定

1. **商户键（merchant key）**：由 `Payee` 和对方账号组成。`Payee` 部分小写、去掉数字和 `*#`、合并空格（`payeeKey`）；交易有对方账号（目前只有 Kiwibank 的 `Other Party Account Number`，解析为 `counterpartyAccount`）时，再加上只保留数字的对方账号。ASB、ANZ 没有对方账号，键和以前一样。查表、评估分组、LLM 去重都用这个键，定义只在 core 里有一份。
   - 原因（2026-11-20）：Kiwibank 的房贷还款和 Kiwibank 几个账户之间的互转都是同一个户名，只按户名查，最大的键（131 行）里房贷只占 68%，整批进待确认。按 labelled 数据统计，“某个标签占 80% 以上的键”覆盖的行数：只用户名 8 / 187，户名 + Memo 102 / 187，户名 + 对方账号 174 / 187（同一批数据上数的，只说明分得开，真实效果看评估）。
   - 局限：房贷换了新贷款账号时，第一次查不到历史，交给分类器或待确认。
2. **配置与数据分开**，都在仓库根目录，由各个包共用：
   ```
   config/            CONFIG_DIR，你维护；gitignore（*.example.json 除外）
     accounts.json
     categories.json
   data/              DATA_DIR，内容全部 gitignore
     raw/             原始 CSV（你放入，长期保留）
       moneywiz.csv                      所有账户的 MoneyWiz 导出（一份，每次覆盖；导出时日期选 YYYY/MM/DD）
       asb-functor-limited/              每个上传账户一个目录（共 11 个），只放银行流水
         statement-2025-10_2026-10.csv   首次的 1 年导出
         <银行导出的原文件名>.csv          之后随时放入，日期范围可以重叠
       anz-go/
       kiwibank-offset/
       ...
     labelled/        labeller 输出，每个账户一个文件（如 asb-functor-limited.csv）
     baseline/        阶段 0 迁移前保存的输出
     eval/            切分结果、临时模型、评估报告
     history.json     线上查表用
   ```
   - 所有 CLI、脚本和服务都读 `CONFIG_DIR` / `DATA_DIR`，默认值为上面两个目录；modeller 的 Docker 容器挂载 `data/`。
   - 各个包不再自己存放数据；`labelled/`、`eval/`、`history.json` 都可以从 `raw/` 重新生成，备份只需 `config/` 和 `data/raw/`。
   - `raw/` 下的目录名为 `<银行>-<账户 slug>`，银行前缀（`asb` / `anz` / `kiwibank`）决定用哪个解析器，账户名取自 MoneyWiz 账本的 `Account` 列，因此 labeller 不需要读取配置。
   - 同一账户的流水文件日期范围可以重叠，labeller **按天合并**：每一天只取覆盖这一天、且最晚日期最晚的那份文件中这一天的全部行（文件的日期范围取其中交易的最早和最晚日期；最晚日期相同时取这一天行数多的那份）。银行导出的都是整天的交易，所以不会误删同一天同一商户同金额的合法交易，也能用新文件补全导出当天还不完整的交易。不按行去重。
   - 服务每次请求重新读取配置和历史，改完立即生效，无需重启。ONNX 模型例外：按路径缓存，重新训练后要重启 categorizer。
   - **缺失或损坏时降级**：某个文件不存在或校验失败，对应的层跳过并记录一条警告（不含内容），服务照常运行。启动时打印每个文件的加载状态。
3. **`accounts.json`**：你所有的 MoneyWiz 账户，每个一条。同一个列表同时描述“上传流水的账户”和“转账的对方账户”（对方账户也是你自己的账户）。
   ```json
   {
     "accounts": [
       {
         "moneyWizName": "ASB Functor Limited",
         "bank": "asb",
         "accountNumber": "<本账户账号>",
         "notes": "Company account, also used for some personal spending.",
         "identifiers": ["<作为转账对象时的账号或文本>"]
       },
       { "moneyWizName": "Investnow", "identifiers": ["<账号或文本>"] }
     ]
   }
   ```
   - `bank`、`accountNumber`（上传流水的账户才有）：用于识别上传的文件属于哪个账户（设计决定 15）。有 `bank` 的账户即“上传账户”，其余只是转账对象。
   - `identifiers`（可选）：用于识别对方是这个账户的转账（转出、转入都算），可以写账号也可以写文本。在 `Payee` 和 `Memo` 里分别查找子串，不区分大小写，两边都先去掉空格和 `-`（ASB 内部互转的 Memo 把账号写成 `12-3456- 1234567-00`，多一个空格；2026-11-22 决定）。交易有对方账号时，含数字的 identifier 还和对方账号比较，两边都只保留数字后完全相同才算命中。
   - 对方账号命中时以它为准，忽略 `Payee` / `Memo` 的命中：账号是完全相同，文本只是子串。例如 ASB 子账户转到 Kiwibank 时，对方账号是子账户的，户名却和主账户一样（2026-11-22 决定，原定阶段 2b 的“对方账号优先”提前）。
   - `notes`（可选）：你对这个账户的说明和分类规则（例如哪些算 `Company cost`），分类该账户的交易时写进 LLM 提示。用英文写，和账本的类别名、提示词一致（2026-11-24 决定）。随时可改，下次请求生效。
   - 加载时校验：每个 identifier 去掉空格和 `-` 后至少 4 个字符，各账户之间不重复（同样去掉空格和 `-`、不区分大小写后比较）；`moneyWizName` 不重复。否则整个文件按“校验失败”处理。
   - 一笔交易命中多个账户 → 待确认；例外：转入命中的账户全是上传账户时确定为转账、不输出（设计决定 16）。
   - 规则未命中时由历史兜底：历史中该商户键是转账，且对方账户占比达到阈值 → 转账；是转账但对方账户不一致 → 待确认，`Description` 写候选账户。
4. **`categories.json`**：合法类别列表（分类器只能从中选）、可选的类别说明（写进 LLM 提示，例如“哪些算 Company cost”）、旧标签别名（`"Donation": "Social/Gift/Donation"`）。初版由脚本从现有数据生成，你再修改。
5. **类别规范化**（唯一一份，在 core 中），分两级：
   - **格式规范化**：`►` 转换为 ` > `、合并多余空格。labeller 输出只做这一级，因此 labeller 不需要读取任何配置。
   - **完整规范化**：格式规范化 + 应用 `categories.json` 别名。用于历史生成、**查表结果**、**所有分类器的输出**、评估时的标准答案，之后再与 `categories.json` 校验。这样改了类别名或别名之后，旧的历史和旧的 ONNX 模型也能对上。
6. **历史查表**：`history.json` **按账户分开**，记录 账户 → 商户键 → 各类别（或转账账户）计数。训练和历史的账户来自 labeller 输出的 `Account` 列；线上来自识别出的账户（设计决定 15；最初是 `/upload` 的 `account` 参数）。`accounts.json` 正常但 `account` 缺失或不在其中时，跳过历史层和规则层并在处理汇总中警告；`accounts.json` 本身缺失或校验失败时，只跳过规则层，历史层仍按账户名查（同样警告）。多数占比 ≥ 阈值（初定 0.8，由评估调整）才采用。见过但占比不够的商户（例如同一家餐厅在公司账户里有时记 `Company cost`、有时记 `Dining/Eating Out`）作为待确认，附上占比最高的类别作为建议，不交给分类器：分类器学的是同一批数据，也分不清公私（2026-11-19 决定）。由 `build-history` 脚本从 labeller 输出生成：原子写入；遇到 `categories.json` 中不存在的类别时列出来。
7. **分类器接口**：`Classifier` 接口，实现 `OllamaClassifier` 和 `OnnxClassifier`；调用方只依赖接口。第 3 层由一个分类器（ONNX）和一个可选的第二意见（Ollama）组成。`OLLAMA_URL`、`OLLAMA_MODEL` 来自环境变量，未配置时只用 ONNX。
8. **Ollama 调用**：
   - `/api/chat`，输出 `{ category, confident }`，`temperature: 0`，关闭思考模式。原定用 JSON schema 约束输出，但本机模型不支持结构化输出，改为提示里要求 JSON、严格解析（2026-11-23，见阶段 4 实现细节）。
   - 提示包含类别列表、类别说明、该账户的 `notes`、每个类别几个**同一账户**的历史商户例子（只取自构建历史所用的数据，只用 `Payee`，不带商户键里的对方账号），以及交易的商户、去掉数字后的 Memo、类型、金额。不含账号、日期。
   - 同一份文件内**按商户键去重**后再调用，结果套用到该商户的所有交易。
   - 单次请求超时 30 秒，整份文件总截止时间 3 分钟（均可由环境变量配置）。超过截止时间后剩下的交易走 ONNX。不重试，失败即降级。
   - 初版逐个商户串行请求（Ollama 同时也在服务简报 agent），太慢再考虑批量。
9. **输出不可信**：分类器返回的类别经规范化后不在 `categories.json` 中 → 不采用；LLM 的答案不单独采用：与 ONNX 的类别相同才采用，有把握地不同则让 ONNX 有把握的答案也进待确认；回复格式不对算没有答案（2026-11-24）。商户名等外部文本只作为数据放进提示。
10. **失败降级**：Ollama 超时、出错或没有配置 → 和只用 ONNX 一样；ONNX 失败 → LLM 的答案只作为待确认的建议。单笔失败不影响整份文件。
11. **待确认在 CSV 中的表示**：`Category` 留空，建议写入 `Description`（MoneyWiz 会导入并导出这一列；现有 CSV 中它一直为空），内容用英文、只用 ASCII 字符，以 `[Review]` 开头，例如 `[Review] Suggested: Food & Dining > Groceries (history 72%)`、`[Review] Possible transfer -> ANZ go / ASB Budget (change to transfer)`。导入后这些交易显示为 No Category，可在 MoneyWiz 中搜索 `[Review]` 找到，由你手动处理。不新增 MoneyWiz 不认识的列：`Probability`、`Source` 等调试信息只放在处理汇总和评估报告中。拿不准的转入也作为待确认行输出（如 `[Review] Possible transfer from ANZ go (delete if imported from ANZ go)`）：宁可让你删一笔，也不静默丢掉一笔真实收入。处理方式：在 MoneyWiz 里搜索 `[Review]`，改类别（或删除），再删掉 `Description` 中的提示；重新导入改不了已导入交易的类别。
12. **评估方法**：两个评估集，各有用途：
    - **时间切分**：以数据中最晚的交易日期为准（不读系统时钟），最后 2 个月为测试集，之前的数据用于构建历史和训练。测**端到端**：总体准确率、各层覆盖率和准确率、转账识别、转账被误分为消费类别的笔数、被规则误判为转账的笔数。ANZ 测试集只有约 54 笔，数字只作参考。
    - **商户分组切分**：固定随机种子，抽 25% 的商户作为测试集，这些商户的所有交易都不参与训练和历史构建。只测**第 3 层分类器**：准确率（不含待确认）、待确认比例、平均和总耗时。
    - 两套报告都**按账户**分别输出。
    - 评估脚本用 TypeScript 写在 categorizer 里，直接跑线上同一套分层代码；ONNX 用 Python 在对应训练集上重新训练。一条命令（`eval-all`）完成切分 → 训练 → 评估。
13. **刷新历史**（不必按月）：随时把银行流水（保留原文件名）放进 `data/raw/<账户目录>/`，用最新的 MoneyWiz 导出（所有账户）覆盖 `data/raw/moneywiz.csv` → labeller → `build-history`，后两步合并成一条命令 `refresh-history`。最好在 MoneyWiz 里处理完待确认之后再刷新；`Category` 为空的行不进入历史。写进 README。不刷新的话新商户永远不会进入历史。
14. **处理汇总**：上传接口（`/api/categorize`）在返回 CSV 的同时返回汇总：每个文件识别到的账户、各来源笔数（`account-rule` / `history` / `llm` / `onnx` / `review`）、转出转账数、同批配对数、未输出的转入（按对方账户分组，设计决定 16）、作为待确认输出的转入数、导入提示（“日期格式请选 YYYY-MM-DD”“与已导入的日期重叠时 MoneyWiz 会提示重复，默认 Clear & Reconcile 即可”）和警告（如“Ollama 不可用，已降级到 ONNX”“`history.json` 缺失”“文件无法识别账户”“所有日期都 ≤ 12 号，默认日期格式是错的”）。放在 JSON 响应里（见阶段 5），网页客户端直接展示给你，避免服务静默降级而你察觉不到。汇总只含计数、账户名和固定的提示文字，不含商户名、金额（与日志脱敏一致）。原来给 Slack bot 用的 `/upload` 把汇总放在响应头 `X-Categorize-Summary`，阶段 7 随 Slack bot 删除。
15. **多账户批处理**：上传接口一次接收多个流水文件，生成一个 CSV（`Account` 列为 MoneyWiz 账户名）。每个文件对应的账户：
    - ASB：文件头 `Bank ..; Branch ..; Account ..`；
    - Kiwibank：内容中的 `Account number` 列（所有行必须一致，否则报错）；
    - ANZ：内容里没有账号，用上传时的原始文件名开头的账号（银行导出的文件名，不要改名）；
    - 都按 `accountNumber` 匹配（比较前去掉空格和 `-`，并统一后缀位数）。
    - **后缀统一**：新西兰账号是银行 2 位 + 分行 4 位 + 账号 7 位 + 后缀 2 或 3 位，同一个账户的后缀有的写 `01`、有的写 `001`。core 的一个函数（`normalizeAccountNumber`）：按空格或 `-` 分成 4 段时，账号段 8 位且以 0 开头、后缀 3 位且以 0 开头的各去掉开头的 0；不分段时只保留数字，16 位且后缀以 0 开头时去掉这个 0；其他原样只保留数字。只用在**整段就是一个账号**的比较上：文件识别、对方账号（`counterpartyAccount`）与只由数字、空格和 `-` 组成的 identifier 的比较。`Payee` / `Memo` 的文本子串匹配不统一：自由文本里分不清账号在哪里结束，删掉一个 0 可能对上不相干的账户，而账户规则一命中就是转账；后缀写法不同时，由你给账户多加一个 identifier。商户键里的对方账号数字（`accountDigits`）不变，`history.json` 的键保持稳定。依据（2026-11-23）：11 个流水文件的账号都与 `accountNumber` 完全一致；文本中约 950 个账号只有 1 个后缀写法不同（已加 identifier）。
    - 解析器只接收字符串，所以 ANZ 的文件名由上传层取出后传给识别函数，不进解析器；
    - 识别不了的文件不处理，在汇总中报错；其余文件照常处理。
16. **转账输出**（在分层分类之后）：**上传账户之间的转账只输出转出那一边，转入那一边永远不输出**，不论另一边是否在同一批上传。MoneyWiz 会从转出那一边自动生成转入，所以分几批、按什么顺序上传都不会重复，也不需要等另一边。原因：测试证明两边日期不同时 MoneyWiz 会重复记账。代价：转入方的日期取转出日期，可能比实际到账早一两天。
    - **同批配对**（先做）：同一批中两个上传账户的一笔转出和一笔转入，金额相同、正负相反、日期相差 ≤ 3 天，且**任一边**已识别为转账（对方账号、账户规则或历史，且指向另一边所在账户或包含它）→ 两边都按转账处理：转出的对方账户就是转入所在的账户，转入不输出。一对一配对，先配日期差 0 天的，再配 1 天、2 天、3 天的（这样前面的转出不会抢走后面的转出唯一的配对）；同一日期差下转出按日期从早到晚处理；最近的候选仍有多个时，都在同一个账户里就照样一对一配对（配哪一笔结果都一样：转出指向这个账户，转入不输出），分属不同账户才不配对，各自按下面的规则处理；同一账户里取日期最早的一笔。已确定的转账（不是待确认）只和它指向的账户配对，不会被改成别的账户。依据（2026-11-23，用账本模拟 566 笔上传账户之间的转出）：545 笔最近的候选就是账本里的那一笔，11 笔是同一账户里同日同金额的两笔，10 笔另一边不在数据范围内；两边日期差 0 天 539 笔、1 天 13 笔、2 天 3 笔、3 天 1 笔。
    - **转出**（金额为负）：
      - 恰好识别出一个对方账户：输出，`Transfers` = 对方账户（上传账户或投资平台都一样）。
      - 疑似转账但对方账户不止一个或拿不准：作为待确认输出，`Description` 提示改成转账，如 `[Review] Possible transfer -> ANZ go / ASB Budget (change to transfer)`。在 MoneyWiz 里改成转账后，它会补上另一边。
    - **转入**（金额为正）：转入不输出，所以只需判断“是不是来自某个上传账户”，不需要知道是哪一个。
      - 确定来自上传账户时不输出。“确定”指：对方账号命中上传账户（目前只有 Kiwibank 的 `Other Party Account Number`，解析为 `counterpartyAccount`，优先于文本规则和历史）；命中的账户规则**全部**是上传账户（一个或多个）；历史达到阈值且候选账户都是上传账户；或者同批配对成功。
      - 确定来自非上传账户（投资平台，恰好一个）：照常输出为转账，MoneyWiz 在投资平台账户生成另一边。
      - 不知道哪些账户是上传账户时（`accounts.json` 缺失或无效），转入不能确定，转账类的转入也作为待确认输出。
      - 其余情况作为待确认输出（设计决定 11）：命中的账户里同时有上传账户和投资平台，或分不清是转账还是真实收入。由你在 MoneyWiz 里删掉或改类别。
    - 依赖：转入不输出的前提是对方账户的那笔转出最终作为转账进入 MoneyWiz（自动识别，或你把待确认改成转账）。对方账户尚未上传时，这段时间里转入账户的余额会暂时少这笔钱。因此处理汇总列出“未输出的转入”（按对方账户分组，对方不确定时记为“上传账户之一”），并提示“请确认对方账户的这笔转出已经或将会作为转账导入”。
17. **日期输出格式**：CSV 日期为 `YYYY-MM-DD`（core 内部已统一为 `YYYY/MM/DD`，只需换分隔符），导入时选 `YYYY-MM-DD`。
18. **重复导入**：categorizer 无状态，不记录导入过哪些交易；同一账户上传的日期范围与已导入的重叠时，由 MoneyWiz 导入时的重复检测处理（按日期 + 金额一对一配对，默认 Clear & Reconcile 即可）。处理汇总的导入提示里写明这一点。手动记过的交易如与流水同日同金额也会被列为重复，导入时留意。备选（未采用，MoneyWiz 的行为变化时再考虑）：上传时由你填一个起始日期，只输出这天之后的交易。
19. **利息和预扣税规则**（第 0 层，在账户规则之前）：银行自动生成、格式固定的两种行直接判定类别，来源 `bank-rule`。
    - 利息 → `Interest`：`Tran Type` 为 `Credit Interest Paid`（ANZ）、`INTEREST CREDIT`（Kiwibank）或 `INT`（ASB），且金额为正。
    - 预扣税 → `Taxes`：`Tran Type` 为 `Withholding Tax`（ANZ）或 `IRD WITHHOLDING TAX`（Kiwibank），或者 `Tran Type` 为 `DEBIT` 且 `Payee` 同时含 “interest” 和 “tax”（ASB，不区分大小写；`DEBIT` 也用于别的扣款，所以要加文字条件），且金额为负。
    - 方向不对的行不命中，交给后面的层。按 `Tran Type` 判断，不看银行：三家的取值互不重叠，也就不需要知道交易来自哪家银行。
    - 规则和两个类别名是代码常量（很少改），与其他层的结果一样经完整规范化并对照 `categories.json` 校验，不在其中 → 待确认（`invalid-category`）。
    - 依据（2026-11-23，全部 labelled 数据，只看计数）：命中 256 行，其中 250 行账本里没有记录、6 行过去记为 `Investments` / `Taxes`；没有命中任何其他类别或转账；`Payee`、`Memo`、`Tran Type` 含 interest / withholding 的未匹配行全部命中。

### 包结构

```mermaid
flowchart LR
  CORE["js-bank-statement-core"]
  L["js-bank-statement-labeller"] --> CORE
  C["js-bank-statement-categorizer"] --> CORE
  SRV["server"] --> C
  SRV --> L
  W["web-client"] -.->|HTTP| SRV
```

- **`js-bank-statement-core`（新建）**：只放 labeller 与 categorizer 都要用、且必须完全一致的纯函数，不做 I/O。
  - `src/transaction/`：`Transaction` 类型
  - `src/parsers/`：银行流水 CSV 文本 → `Transaction[]`。以 labeller 和 categorizer 现有实现为参考统一行为：**只支持 CSV**（不依赖 xlsx）；三家银行共用一个处理引号的 CSV 行解析函数；`Date` 一律为 `YYYY/MM/DD`。labeller 和 categorizer 都改用它。
  - `src/categories/`：类别格式规范化、完整规范化（含别名）与校验
  - `src/payee/`：商户键规范化
  - 读文件由调用方负责，core 只接收字符串。
- labeller、modeller 的职责不变。server 和 web-client 在阶段 5、6 加入；Slack bot 在阶段 7 下线。
- 构建顺序由 `lerna run build` 按依赖处理；categorizer 的 Docker 镜像在阶段 5 加入 core 的构建。

### 代码约定

- **按领域分目录**，每个目录通过 `index.ts` 暴露小的公开 API，其他目录只从 `index.ts` 引入；跨包只从包的入口引入。categorizer 计划结构：
  - `src/config/`：读取并校验 `accounts.json`、`categories.json`
  - `src/history/`：`history.json` 的生成与查表
  - `src/classifiers/`：`Classifier` 接口、`onnx/`、`ollama/`
  - `src/pipeline/`：分层编排、`source` 字段
  - `src/money-wiz/`：CSV 生成（现 `money-wiz-file-generator.ts` 移入）
  - `src/eval/`：评估脚本
  - 依赖方向：`pipeline` → `bank-rules` / `account-rules` / `classifiers` / `history` / `config`；`account-rules`、`statements` 可以依赖 `config`（账户类型和 identifier 的比较方式）；`transfers` 只依赖 `pipeline` 的类型；`batch` → `pipeline` / `transfers` / `classifiers`；`eval` 可以依赖以上所有模块；其余互不引用（`history/cli.ts` 是命令行入口，可以读 `config`）；都可以依赖 core 和 `files`；`categorize` → `batch` / `statements` / `money-wiz` / `classifiers` / `pipeline`（`defaultDeps`：读取配置、每家银行的 ONNX 模型，server 和命令行共用）；`money-wiz` 只依赖 `pipeline`、`transfers` 的类型；`index.ts`（HTTP）只依赖 `categorize`、`classifiers`、`pipeline`（读取配置）和 `files`（`DATA_DIR` / `CONFIG_DIR` 的默认路径）。
- **纯函数为主**：规范化、规则匹配、查表、CSV 生成都是纯函数；读文件、HTTP、ONNX 推理放在边缘。函数只接收用到的参数（例如 `Pick<Config, 'accounts'>`）。
- **预期内的错误是返回值**：配置校验失败、Ollama 超时、输出非法等返回 `{ ok: false, error }`，不抛异常；只有编程错误才抛。
- **不修改输入**：用 `map` / `filter`，排序前先复制。
- `DATA_DIR` 中的文件**原子写入**（先写临时文件再 rename）。
- 单元测试放在代码旁边（`foo.ts` → `foo.test.ts`），共享样例放 `test/fixtures/`，只用虚构数据，不放真实流水。
- 日志集中脱敏：账号、商户名、金额不进日志；只记录数量和来源统计。
- 这些约定在阶段 0 写入新建的 `AGENTS.md`。

### 工具链

仓库现状是 yarn + Lerna、CommonJS、jest、prettier，没有 ESLint。全局偏好是 pnpm、ESM、`#/` 子路径导入、用 ESLint 强制模块边界。

**决定：本计划沿用仓库现状**，不做迁移，避免和准确率改进混在一起。模块边界暂时靠 `index.ts` 约定和代码审查保证。工具链迁移放入 Backlog，单独规划。

### 部署与过渡

- 只在本地 Docker 运行（`docker compose`），只有本机能访问。
- 原来的 GCP 部署和 Slack bot 在网页客户端（阶段 6）验收后下线（阶段 7）；此前 GCP 冻结在旧版本，不触发部署 workflow。

### 将来的扩展

- 多用户 / 多实例：配置和数据都按目录隔离，`CONFIG_DIR` / `DATA_DIR` 指向不同目录即可。
- 换模型或换云端 LLM：新增一个 `Classifier` 实现。
- 回到云端部署：配置和数据通过 Secret Manager / 存储卷挂载；缺失时已有降级行为。
- 入口：`packages/server` 是唯一的 HTTP 服务，categorizer 和 labeller 是库；网页客户端是单独的包，只通过 `docs/server-api.md` 里的接口访问 server；以后加别的入口（例如聊天工具）也一样。

## 阶段

### 每个阶段通用的完成标准

- 每个功能实现后运行 `/code-review` 审查它的 diff，修复发现的问题后才算完成。
- 阶段结束时用 `code-reviewer` agent 对照本计划、`AGENTS.md` 审查整个阶段的 diff。
- 涉及的所有包：单元测试通过、`tsc` 通过、prettier 格式检查通过。
- 同步更新 README、`CLAUDE.md` 和相关包的 README。
- 新定下的约定写入 `AGENTS.md`；设计有变化时先改本文件再改代码。
- 如实报告验证情况：单元测试、真实数据运行，还是没有验证。
- 你本人试用过才算阶段完成；完成后在该阶段标题下写明状态（日期、commit）；提交由你决定，计划和代码分开提交。

### 阶段 0：共享包 `js-bank-statement-core`

状态：已完成（2026-11-15，commit `12d962b`）。

1. 建立 `config/`、`data/` 目录与 gitignore；经你同意后，把 `labeller/files/` 和 `transaction-modeller/notebooks/data/` 中的文件按设计决定 2 的命名移到 `data/raw/<账户目录>/`（例如 `ASB-raw-1-y.csv` → `asb-functor-limited/statement-2025-10_2026-10.csv`，`ASB-mw-1-y.csv` / `ANZ-mw-1-y.csv` 只是单账户的旧导出，用于阶段 0 基线，放在 `data/legacy-moneywiz/<账户目录>.csv`（不放 `raw/`，以免破坏 `raw/` 的目录约定）；之后由你导出一份所有账户的 1 年 `moneywiz.csv` 替代）。
2. **保存基线**（改任何代码之前）：用当前代码生成 ASB、ANZ（以及 Kiwibank，如有数据）的 labeller 输出，和 categorizer 返回的 MoneyWiz CSV，存入 `data/baseline/`。
3. 列出 labeller 与 categorizer 两份解析实现的所有差异（字段映射、日期、引号处理），由你确认以哪边为准。
   - 结论（2026-11-15）：真实数据上 Payee、Amount、Tran Type 三家都一致；差异只有 ASB 日期格式（categorizer 输出 `M/D/YY`）和 ANZ 6 行 Memo 的多余空格（labeller 不去空格）。去掉首尾空格后，ASB 另有 3 行变化（两边原来都不去空格，对比时没有发现）：2 行 Memo、1 行 Payee；categorizer 推断时本来就对 Payee / Memo 去空格，分类结果不变。统一为：`Date` 一律 `YYYY/MM/DD`；所有字段去掉首尾空格；core 自己实现 RFC 4180 CSV 解析（引号、引号内逗号、`""` 转义、`\r\n`、BOM），所有字段按文本读取，不用 xlsx；Payee / Memo 提取规则不变。labeller 读 MoneyWiz 账本、categorizer 生成 CSV 暂时仍用 xlsx（阶段 1a / 3 再换）。
   - 现有 CSV 输出并没有 `sep=,` 行（`CSV_HEADER_ROW` 未使用），阶段 0 只更正 `CLAUDE.md`，阶段 3 重写输出时处理。
4. 新建 `AGENTS.md`，写入“包结构”“代码约定”“工具链”“部署与过渡”的内容。
5. 新建 `packages/js-bank-statement-core`（TypeScript、CommonJS、jest，与现有包一致）：`Transaction` 类型（含可选的 `counterpartyAccount`，Kiwibank 解析器填写）、共用的 CSV 行解析函数（处理引号，三家银行都用它，替换 ANZ 现在的 `split(',')`）、三家银行的解析器（按第 3 步的结论统一）及测试。解析器接收字符串，读文件由调用方负责。
6. categorizer 改用 core 的解析器，删除自己的副本；收到非 CSV 文件时返回清楚的错误信息。
7. labeller 改用 core 的解析器解析流水，删除 `parseAnzRow`、`fixAnzDateCells` 等重复实现（账本仍用现有方式读取）；输入输出路径默认指向 `data/`。
8. 更新根 README 的包列表、`CLAUDE.md` 的架构说明（流水只支持 CSV）。

**验收标准**

- 三个包的单元测试、`tsc` 都通过；`lerna run build` 能按顺序构建。
- labeller 新输出、categorizer 返回的 MoneyWiz CSV 都与 `data/baseline/` 逐行一致，差异只能来自第 3 步你已确认的项（日期格式不算差异：`formatDate` 会把 `YYYY/MM/DD` 转回 `M/D/YY`）。
- 上传 xlsx 文件时返回明确的错误信息。
- 解析器测试覆盖：带引号且含逗号的字段（三家银行）、Kiwibank 的 `counterpartyAccount`。
- 你本人运行一次 labeller 和 categorizer。

### 阶段 1a：数据质量

状态：已完成（2026-11-18，commit `f52dea4`）。

1. 修复 `categorizer.ts` 概率 `slice` 的 bug，并补单元测试。
2. 类别规范化（格式 / 完整两级）与商户键规范化函数放入 core（`src/categories/`、`src/payee/`）。
3. labeller：
   - 按账户目录处理：读取该目录下所有 `.csv` 流水并按天合并（设计决定 2），以及 `data/raw/moneywiz.csv` 中 `Account` 等于该账户的行（跳过 `Name` 非空的账户汇总行），输出 `data/labelled/<账户目录>.csv`。
   - 输出新增 `Account` 列（取自账本的 `Account`）。
   - 第一轮：全部精确匹配（日期 + 金额），每条账本记录只能被匹配一次。
   - 第二轮：对剩下的行在 ±3 天内找同金额的账本记录，取日期最近的；有多条候选且类别不同时留空，计为“有歧义”。
   - 输出新增 `Transfers` 列，保留转账行；类别只做格式规范化。
   - 运行结束打印汇总：精确匹配、误差匹配、有歧义、未匹配、转账各多少行。
4. 生成 `config/categories.example.json`（虚构示例）和你的初版 `config/categories.json`（从数据生成，含新增的 `Interest`，由你修改）。别名不由脚本猜：我根据生成的类别列表提出建议，你决定后写入。决定（2026-11-18）：建议的几组都不合并，`aliases` 暂为空；`Housing > House Insurance 2` 是第二套房子的保险，与 `Housing > Home Insurance` 分开。样本很少的类别、已结束的类别（`House sale`、`Rental` 等）和层级不统一的类别暂不处理，原样保留。

实现细节（2026-11-16，计划未规定的部分）：

- labeller 命令：`label-bank-statement [账户目录...]`，不带参数时处理 `raw/` 下所有目录；账本固定为 `raw/moneywiz.csv`；MoneyWiz 账户取 slug 等于目录名的那个（`ASB Functor Limited` → `asb-functor-limited`），匹配到多个时报错。
- 按天合并：文件的日期范围取其中交易的最早到最晚日期；最晚日期相同、这一天行数也相同时，取文件名排在前面的（按字符编码排序，与系统语言无关）。
- 第二轮匹配：候选的类别或转账对象（两者都比较）不一致时为“有歧义”，不占用账本记录；其余行在一对一的前提下尽量多地匹配，优先日期更近的。
- 账本中某行日期或金额无法读取时，只有该行所属账户失败，其他账户照常处理。
- 所有流水解析都要求金额能读成分（`-10.00`、`- 10.00`、`1,234.56`），否则整份文件报错；`/upload` 遇到 `$10.00`、`(10.00)` 这类金额会返回 400。
- 报错和汇总不输出文件名：ANZ、Kiwibank 的文件名以账号开头，按“第几份文件”报告。
- `categories.json` 格式：`{ "categories": [{ "name", "description"? }], "aliases": { "旧名": "现名" } }`，由 core 校验（名称不重复、别名指向存在的类别、别名不与类别同名）；`suggest-categories` 不覆盖已有文件。
- 汇总里的利息行：未匹配行中 `Tran Type`、`Payee`、`Memo` 含 “interest” 的行。
- 账本中既无类别也非转账的行（手动调整余额）不参与匹配，汇总里单独计数（2026-11-18）。

**验收标准**

- 对现有 2025-10 ~ 2026-10 的流水：精确匹配行数与背景一致（ASB 1118、ANZ 348，一对一匹配以及改用全账户 `moneywiz.csv` 造成的差异逐条说明）；误差匹配约找回 ANZ 39 行、ASB 3 行；ANZ 未匹配行 < 5（不含转账和利息行，利息行在汇总中单独列出）。
- 单元测试覆盖：两轮匹配（含歧义、一对一）、重叠文件按天合并（含同一天多笔相同交易、最晚日期相同）、类别规范化、概率修复。
- 你本人运行一次 labeller 并查看汇总，审阅初版 `categories.json`。

### 阶段 1b：评估基线

状态：已完成（2026-11-18，commit `fcfa674`）。

1. 训练脚本：把 notebook 的训练步骤整理成非交互的 `train.py <bank> <labelled.csv> <out-dir>`（notebook 保留），在 transaction-modeller 的 Docker 镜像中运行，挂载 `data/`。
2. 切分脚本：`data/labelled/` → `data/eval/` 下时间切分和商户分组切分两套 `train.csv` / `test.csv`。
3. 评估脚本 `eval`：按设计决定 12 输出两套报告。
4. `eval-all` 一条命令完成切分 → 训练 → 评估。
5. 测出**现有方案**（只用 ONNX，在各自训练集上重新训练）的基线，写入本文件。

实现细节（2026-11-18，计划未规定的部分）：

- 位置：切分、评估和 `eval-all` 用 TypeScript 写在 categorizer 的 `src/eval/`；`train.py` 放在 `packages/transaction-modeller/`，运行时以只读方式挂载，改脚本不必重建镜像。句向量模型缓存在 Docker 命名卷 `transaction-modeller-cache` 里，不放进 `data/`。
- 样本：只用有标签的行，也就是有类别或有转账对象的行；未匹配、有歧义的行不进训练集也不进测试集。类别先做完整规范化（应用 `categories.json` 的别名）；规范化后不在 `categories.json` 里的类别会全部列出，并且这次切分失败。
- 按银行切分和训练：线上是每家银行一个模型，所以写成 `data/eval/<time|merchant>/<bank>/train.csv`、`test.csv`，训练输出到同目录下的 `model/`。报告按 `Account` 列分账户统计。
- 时间切分：截止日期取**所有**有标签行里最晚的日期，往前推 2 个日历月。晚于截止日期的行进测试集，其余进训练集。所有账户用同一个截止日期。日期只做字符串运算，不读系统时钟，也不受时区影响。
- 商户分组切分：只用消费行，因为第 3 层看不到转账。所有商户键（不分账户）按码元顺序排序，用固定种子打乱，取 25% 作为测试商户。
- `train.py <bank> <labelled.csv> <out-dir>`：训练步骤和 notebook 一样（`Payee Memo Tran Type` 文本、MiniLM 句向量、LogisticRegression），区别是：
  - 用全部输入行训练，不再另外留出 20%；
  - 输出 `<bank>_transaction_classifier.onnx`，以及 `<bank>_transaction_categories.json`。这个 json 写的是类别列表，而 notebook 写的是逐行标签；categorizer 不读这个文件。
  - 训练集里少于 2 个类别时报错退出，`eval-all` 跳过这家银行，其他照常。
- 评估时用线上同一套推断代码：categorizer 的 ONNX 推断改为可以传入模型路径，线上路径不变。
- 现有方案的指标：
  - **时间切分**：
    - 总体准确率：转账行永远算错，因为 ONNX 不会输出转账；
    - 消费行准确率；
    - 转账识别数：现有方案为 0；
    - 转账被分成消费类别的笔数：现有方案等于转账行数；
    - 被误判为转账的笔数：现有方案为 0；
    - 各来源覆盖率：现有方案 ONNX 占 100%。
  - **商户分组切分**：准确率、待确认比例（现有方案没有阈值，为 0）、平均耗时和总耗时。
- 报告：原子写入 `data/eval/report.json`，同时在终端打印表格。只包含计数、比例和账户名，不包含商户名和金额。
- `eval-all` 运行前先检查 `transaction-modeller` 镜像是否存在，不存在时提示构建命令。

**基线：现有方案，只用 ONNX（2026-11-18）**

数据范围：ASB 2025-01 ~ 2026-11，ANZ 和 Kiwibank 2025-10 ~ 2026-11；MoneyWiz 账本记到 2026-11-06；`aliases` 为空。补充了更早的流水之后要重新测。

| 时间切分（测试集为 2026-09-07 之后） | 测试行 | 总体 | 消费行 | 转账识别 | 转账被分成消费 |
|---|---|---|---|---|---|
| ASB Functor Limited | 174 | 67.2% | 76.0% | 0/20 | 20 |
| ANZ go | 60 | 75.0% | 90.0% | 0/10 | 10 |
| Kiwibank free-up（仅供参考） | 21 | 57.1% | 100.0% | 0/9 | 9 |

| 商户分组切分（712 个商户中抽 178 个，种子 42） | 测试行 | 准确率 | 每行耗时（按银行统计） |
|---|---|---|---|
| ASB Functor Limited | 417 | 63.5% | 1.5 ms |
| ANZ go | 114 | 59.6% | 1.7 ms |
| Kiwibank free-up（不可信） | 92 | 96.7% | 1.9 ms |

- 商户分组切分的 Kiwibank 训练集只有 10 行，测试集有 92 行：它的大部分消费都落在被抽中的商户上。这个数字没有参考价值。
- 两次完整运行（切分 → 训练 → 评估）的结果完全相同。

**验收标准**

- `eval-all` 对 ASB、ANZ 都能跑出两套报告，基线数字写入本文件。
- 切分脚本的单元测试：商户分组切分中训练集和测试集没有共同的商户键；固定种子结果可重复。
- 你本人运行一次 `eval-all`。

### 阶段 2a：账户规则 + 历史查表 + 待确认

状态：已完成（2026-11-22，commits `6229361`、`fc50d55`、`f5d4287`）。

1. `accounts.json` 加载、校验与转账识别（规则优先、历史兜底、冲突待确认）。`notes` 由我按待定问题 6 的答案起草（`ASB Functor Limited`：公司主账户，也用于部分个人消费；`ASB Budget`、`ASB Pool`、`ASB GST`：公司子账户；其余：个人账户），你修改；你为各转账对象填写 `identifiers`。
2. `build-history` 脚本与按账户的查表层（查表结果经完整规范化与校验）；`refresh-history` 一条命令完成每月刷新。
3. 分层流水线（暂时只有 ONNX 作为第 3 层，输出经完整规范化与校验）和 `source` 字段。**本阶段流水线只供评估脚本使用，`/upload` 保持原样**，到阶段 3 与新 CSV 格式一起切换。
4. 配置 / 数据文件缺失或损坏时的降级与启动状态日志。
5. 用一整年规范化后的数据重新训练线上 ONNX 模型：新命令 `train-production` 用 `train.py` 直接输出到 categorizer 的 `models/`，删除 `get-models.sh`。`*_categories.json` 从逐行标签改为类别列表。`transaction-modeller/notebooks/models/` 不再纳入 git（加入 gitignore），因为其中的逐行标签和 `.pkl` 都来自真实数据；git 历史里已有的不改写，以后要清理再说（2026-11-19 决定）。
6. 用评估结果确定查表阈值和 ONNX 置信度阈值。

实现细节（2026-11-19，计划未规定的部分）：

- **目录**：`src/config/` 读取并校验 `accounts.json`、`categories.json`；`history.json` 的格式、读取和校验在 `src/history/`；每个文件返回状态（已加载 / 缺失 / 校验失败）；`src/account-rules/` 是转账规则匹配（纯函数）；`src/history/` 负责历史的生成和查表；`src/classifiers/` 放 `Classifier` 接口和 ONNX 实现（阶段 4 在这里加 Ollama）；`src/pipeline/` 负责分层编排。`DATA_DIR` / `CONFIG_DIR` 的默认路径和原子写入从 `src/eval/` 移到包内共用的位置。命令行入口（`src/**/cli.ts`）不进生产构建。
- **`accounts.json` 校验**：顶层只有 `accounts`；`moneyWizName` 非空且不重复；`bank` 可选，必须是 `asb` / `anz` / `kiwibank`；`accountNumber` 可选，去掉首尾空格，按 `normalizeAccountNumber` 各账户之间不重复；上传账户要填才能识别文件（阶段 2b），但没填不算校验失败，只是这个账户的文件识别不了，不连累其他账户的规则和历史（2026-11-23 决定）；`identifiers` 可选，每个去掉空格和 `-` 后至少 4 个字符，去掉空格和 `-`、不区分大小写后各账户之间不重复，只由数字、空格和 `-` 组成的（账号）还要按 `normalizeAccountNumber` 不重复；`notes` 可选；不认识的字段算校验失败，以免拼错的字段被静默忽略。报错只写账户名和原因，不写 identifier 的值（可能是账号）。
- **初版 `config/accounts.json`** 由我生成：17 个账户，名称和账本一致；11 个上传账户填 `bank`，`notes` 按待定问题 6 的答案填；`identifiers` 和 `accountNumber` 留空，由你填。另提交一份虚构的 `config/accounts.example.json`。
- **identifiers 参考文件**：由一次性脚本生成到 `agent-context/transfer-texts.csv`，按对方账户列出 labelled 数据里转账行的 Payee、Memo 和出现次数。只写文件，不在终端或对话里显示内容。这个脚本不进仓库；文件里可能有账号，identifiers 填完后删除。
- **账户规则**（设计决定 3）：跳过交易所在账户自己的 identifiers。先比较对方账号：含数字的 identifier 只保留数字后与只保留数字的对方账号完全相同即命中；有命中就只用这些结果。没有命中时，在 `Payee` 和 `Memo` 里分别查找子串（一个 identifier 不会跨两个字段命中），不区分大小写，两边都去掉空格和 `-`。命中 1 个账户 → 转账（`account-rule`）；命中多个 → 待确认，建议里列出候选账户。转入、转出的区别是阶段 2b 的事，本阶段两种方向一样处理。用 `accountNumber` 识别上传账户（设计决定 16）仍在阶段 2b。
- **对方账号进入 labelled 数据**（2026-11-20）：labelled CSV 在 `Transfers` 后增加 `Counterparty Account` 列（ASB、ANZ 为空），labeller 写入，core 的 `LABELLED_COLUMNS` / `formatLabelled` / `parseLabelled` 一起改。缺这一列的旧 labelled 文件按格式错误处理，提示重新运行 labeller，不做兼容。core 提供 `merchantKey({ Payee, counterpartyAccount })`，`payeeKey` 只作为它的一部分；历史、评估切分和查表都改用 `merchantKey`。`Payee` 部分为空但有对方账号时，键不为空，照常查表。
- **对方账号的隐私**：`history.json` 的键里会有对方账号，它在 gitignore 的 `data/` 下；日志、报告、评估输出仍然只有计数，不打印键。
- **identifiers 参考**：`agent-context/transfer-texts.csv` 没有对方账号；Kiwibank 账户的账号你从网银或流水里直接填。
- **`history.json`**：`{ "version": 1, "accounts": { 账户: { 商户键: { "categories": { 类别: 次数 }, "transfers": { 对方账户: 次数 } } } } }`。版本号不认识时按“校验失败”处理。只收有类别或转账对象的行；商户键为空的行跳过。
- **`build-history`**：读取 `data/labelled/*.csv` 和 `config/categories.json`，原子写入 `data/history.json`，打印账户数、商户键数、行数。类别经完整规范化；有不在 `categories.json` 里的类别时全部列出，并且不写文件，旧的历史保持不变。`refresh-history`（根目录命令）依次运行 labeller 和 `build-history`；labeller 有账户失败时就停下，不用旧的 labelled 文件生成历史。
- **查表**：某商户键的总次数 = 各类别次数 + 各转账次数。
  - 占比最高的转账对象 ≥ 阈值 → 转账（`history`）。两个例外作为待确认，建议这个账户（2026-11-22 决定）：这个对象只出现过 1 次（转账错了等于把钱记到别的账户，比分错类别严重）；`accounts.json` 已加载但其中没有这个账户（例如 MoneyWiz 里改过账户名，旧历史还是旧名字）；
  - 否则，占比最高的类别 ≥ 阈值 → 该类别（`history`）。查表时重新做完整规范化并校验，这样之后改了别名也能对上；规范化后不在 `categories.json` 里的 → 待确认，附建议。Tran Type 在“只会是转账”的列表里时，不采用历史的类别，作为待确认（原因“可能是转账”），附历史的建议（2026-11-22 决定）；
  - 否则，转账占多数但对方账户不一致 → 待确认，列出候选账户；
  - 其余见过的商户 → 待确认，建议占比最高的类别并写明占比；
  - 没见过 → 交给第 3 层。
  
  类别的最少样本数为 1，也就是只见过一次也采用；评估会报告这一类的准确率，需要的话再提高。转账至少 2 次（见上）。商户键为空的交易（例如 Payee 全是数字）当作没见过。
- **只会是转账的 Tran Type**：规则和历史都没认出、但 Tran Type 在每家银行的固定列表里的交易，不交给 ONNX，作为待确认（原因“可能是转账”）。ONNX 的类别里没有转账，交给它一定会被分成消费。列表写成代码常量，注明来源（2026-11-19 按 labelled 数据统计，只统计有标签的行）：ANZ `Transfer`（转账 44 / 消费 0）、ASB `TFR OUT`（55 / 0）、Kiwibank `CREDIT TRANSFER`（23 / 0）。其余类型转账和消费混在一起（如 ASB `TFR IN` 139 / 35），不放进列表。
- **ONNX 层**：一批交易调用一次；概率低于阈值，或类别规范化后不在 `categories.json` 里 → 待确认，附建议和概率。
- **流水线结果**：每笔交易得到其中一种：
  - 类别，来源为 `history` 或 `onnx`；
  - 转账，来源为 `account-rule` 或 `history`；
  - 待确认，带原因和可选的建议。原因包括：规则命中多个账户、历史不一致、历史中转账对象不一致、历史转账只见过一次、历史转账对象不在 `accounts.json` 里、可能是转账（Tran Type）、ONNX 置信度低、类别不合法、分类器失败。
  
  `Description` 文字的格式是阶段 3 的事。
- **缺失或损坏时降级**：
  - `accounts.json` 缺失或校验失败 → 跳过规则层，历史层仍按账户名查；
  - `accounts.json` 存在但交易所在账户不在其中 → 跳过历史层（设计决定 6）和规则层（不知道该跳过哪个账户自己的 identifiers，可能认成转给自己；2026-11-22 决定）；
  - `history.json` 缺失或校验失败（含版本号不认识）→ 跳过历史层；
  - `categories.json` 缺失或校验失败 → 无法校验类别，所有类别结果都改为待确认，附建议；
  - ONNX 加载或推断失败 → 交给它的交易全部待确认。
  
  每种情况都在流水线结果里返回一条警告，不含内容。categorizer 启动时打印这三个文件的状态，只写“已加载（N 个账户）/ 缺失 / 校验失败”。本阶段 `/upload` 不变，只多了这条启动日志。
- **阈值**：写成代码常量，由评估确定后提交，不放进配置文件，因为很少改。`eval-all` 额外打印一张阈值扫描表：查表阈值 0.6 / 0.7 / 0.8 / 0.9 / 1.0，ONNX 阈值 0 / 0.3 / 0.5 / 0.7 / 0.9，每种取值下的覆盖率和准确率。每档同时列出转账误判数（历史层把消费判成转账、把转账判成消费的笔数）。查表阈值取“历史层准确率 ≥ 90% 且转账误判为 0”里最低的一档，覆盖面最大；没有一档满足时保留 0.8 并报告；ONNX 阈值是待确认数量和准确率之间的取舍，我给建议，由你定。数据太少，没有单独的验证集，阈值就在时间切分的测试集上选，所以报告的准确率偏乐观；默认值（查表 0.8）的结果也一并报告用来比较，阶段 2b 补齐数据后用当时最新两个月复核。
  - 结论（2026-11-22，identifiers 填好后的评估）：查表阈值 **0.6**（ASB 历史层 108 行、准确率 91.7%；0.8 时 92 行、92.4%；ANZ、Kiwibank 每档都是 100%）。ONNX 阈值 **0.5**（商户分组切分：ASB 直接分类 41%、准确率 80.7%，ANZ 68%、93.9%，Kiwibank 100%、89.2%），由你选定。
- **评估**：
  - 时间切分跑完整流水线：规则用真实的 `config/accounts.json`；历史只用训练集构建；ONNX 用训练集训练。规则由你按全部数据填写，可能看到了测试期的文本；规则本来就是你的知识，这一点接受。
  - 报告增加：各来源的覆盖率和准确率、按原因统计的待确认数、转到错误账户的转账数、被误判为转账的消费行数。
  - 商户分组切分加上 ONNX 阈值，报告待确认比例。
- **`train-production`**：每家银行用全部有标签的行，类别经完整规范化，转账行不参与训练。训练集写到 `data/eval/production/<bank>/train.csv`，再在 Docker 里训练到 `data/eval/production/<bank>/model/`，两个文件都生成后才逐个原子复制进 categorizer 的 `models/`（训练中途失败不会留下半套模型）。某家银行训练失败时，它的旧模型保留不动。完成后提示重启 categorizer（模型按路径缓存）。新模型是否提交由你决定。

**验收标准**（时间切分）

结果（2026-11-22，阈值查表 0.6、ONNX 0.5，测试期 2026/09/06 之后）：转账识别 39/39；只会是转账的 Tran Type 被分为消费 0；其余转账被分为消费 0；消费被误判为转账 0；历史层准确率 ASB 91.7%（108 行）、ANZ 100%（27 行）、Kiwibank 100%（12 行）；总体准确率 ASB 74.1%（基线 67.2%）、ANZ 91.7%（75.0%）、Kiwibank 100%（57.1%）。


- 转账识别准确率 ≥ 95%；Tran Type 只会是转账的交易被误分为消费类别的笔数为 0，其余转账被误分为消费的笔数如实报告；消费被误判为转账（规则或历史）的笔数为 0。
- 历史层准确率 ≥ 90%（阈值在同一测试集上选出，见实现细节）；总体准确率（待确认计为错误）高于阶段 1b 基线。
- 单元测试覆盖：商户键（含对方账号、只有对方账号）、账户规则（校验、多重命中、对方账号带不带 `-`、不含数字的 identifier 不和对方账号比较、对方账号命中时忽略文本命中、文本里多余的空格和 `-`）、按账户查表与阈值、转账兜底、只会是转账的 Tran Type、空商户键、未知账户、文件缺失或校验失败时的降级。
- 你本人用 `refresh-history` 刷新一次历史。

### 阶段 2b：多账户批处理与转账配对

状态：已完成（2026-11-23，commit `c23aaa8`）。分两批上传并导入 MoneyWiz 的人工检查移到阶段 3。

前提：你导出全部 11 个账户同一时间段的流水和 MoneyWiz 账本，放入 `data/raw/`；`accounts.json` 填好 `bank`、`accountNumber`。已完成（2026-11-23）：流水从 2025-01-01 起，账本到 2026-11 上旬；旧 ASB GST 账户已关闭，流水和账号都看不到了，所以 ASB GST 的流水从 2026-02 起。旧账号从其他 ASB 账户转给 ASB GST 的流水里找出（只有一个不认识的号码，银行和分行与其他 ASB 账户相同，只出现在 13 笔转给 ASB GST 的转账和新账户的第一笔里），作为 identifier 填进 ASB GST，其他账户 2025 年转给它的 13 笔都能被账户规则识别。

1. 文件 → 账户识别（设计决定 15），识别不了的文件报错不处理。
2. 转账输出规则（设计决定 16），作为流水线在分类之后的一步。
3. 利息和预扣税规则（设计决定 19），流水线第 0 层。
4. 用全账户数据的最新两个月复核阶段 2a 定下的阈值和只会是转账的 Tran Type 列表（其他账户的 Tran Type 可能不同）。
5. 评估脚本增加转账报告：转出识别数、未输出的转入数（其中账本里找得到对应转出的比例）、作为待确认输出的转入数、同批配对数；以及 `bank-rule` 命中数（含账本里没有记录的行，这些行不在测试集里）。

**验收标准**（用全账户数据，以 MoneyWiz 账本为标准答案）

- 账本中两个上传账户之间的转账，转出边识别正确率 ≥ 95%；未输出的转入在账本中都能找到对应的转出（误丢真实收入为 0）。
- 输出中每笔内部转账只出现一次（转出一边）；两边分在两批上传时也一样。
- 单元测试覆盖：转出输出；疑似转出（多个候选）作为待确认输出；同批配对双向生效（只有转入被识别时，转出也按转账输出）；转入按对方账号 / 账户规则 / 历史 / 同批配对确定时不输出，包括命中多个上传账户；命中上传账户和投资平台时作为待确认输出；对方为非上传账户的转入照常输出；同日多笔相同金额的配对；文件识别失败；利息和预扣税三家银行的写法、方向不对时不命中、ASB 其他 `DEBIT` 不命中。
- 利息和预扣税：真实数据上命中数与设计决定 19 的依据一致（256 行），没有命中其他类别或转账。

**结果**（2026-11-23，代码未提交）
- 文件识别：11 个流水文件都识别到正确的账户和银行。
- 转账，时间切分（2026/09/06 之后，全部银行作为一批）：转出 44/44 输出为转给正确账户的转账，44 对批内配对；转入 44 笔都没有输出，都是账本里的转账（误丢收入 0，重复记账 0）。
- 转账，全部数据（只用账户规则和配对，不加载历史，避免用测试行本身作答）：转出 561/566（99.1%）正确；另外 4 笔账户规则指向的账户与账本不同，流水里那个账户正好有同金额的转入，与 Budget → Pool 那笔一样是账本按最终去向记账；1 笔没有识别（待确认）。没有输出的转入 587 笔：558 笔是账本里的转账，29 笔账本里没有标签（16 笔在账本结束之后，13 笔 labeller 没配上），都是批内配对的结果；有标签的行误丢收入 0。
- 利息和预扣税：256 行命中（250 行账本里没有记录，`Investments` 3、`Taxes` 3），没有命中其他类别或转账。
- 阈值复核：查表 0.6 仍是“准确率 ≥ 90% 且转账误判为 0”里覆盖最大的一档（ASB 91.7%、ANZ 100%、Kiwibank 100%），ONNX 0.5 不变。只会是转账的 Tran Type：ANZ `Transfer` 303/0、Kiwibank `CREDIT TRANSFER` 63/0、ASB `TFR OUT` 221/1（1 笔是 GST 税款），列表不变。
- 你本人分两批上传并导入 MoneyWiz 的检查要等阶段 3 的 `/upload` 和 CSV 输出，移到阶段 3 的验收标准（2026-11-23 决定）。
- 你本人把同一段时间的流水分两批上传（先一个账户、再另一个账户），都导入 MoneyWiz，检查转账没有重复、余额正确。

### 阶段 3：CSV 输出与切换 `/upload`

状态：已完成（2026-11-23，commits `2833d55`、`2fc4143`）。你本人验收（2026-11-23）：11/07–11/23 的新流水（ASB GST 这段没有交易，其余 10 个账户）分两批（ASB 3 个账户；ANZ 和 Kiwibank 7 个账户）上传并导入 MoneyWiz，余额全部正确，转账无重复；第 1 批未输出的 2 笔转入在导入第 2 批后出现。分类结果总体可以；问题：7 笔历史里没有的新商家（健身房、服装）被 ONNX 以 0.52–0.62 的置信度判为 Dining（ASB Functor 训练数据中 Dining 最多，Fitness/Sport 和 Clothing 很少），这是阶段 4 的验收例子；ONNX 阈值不调（ASB 调到 0.7 时评估中 574 笔里 500 笔要待确认）。重叠上传的检查等你下次下载流水时做。multer 升级到 2.x（1.4.5 有已知 DoS 漏洞）。

1. `/upload` 切换到分层流水线，接收多个文件、返回一个 CSV。
2. MoneyWiz CSV：`Account` 为 MoneyWiz 账户名；日期 `YYYY-MM-DD`；转账只输出转出一边，填 `Transfers`、`Category` 留空；待确认留空 `Category`、按设计决定 11 填 `Description`；去掉 `Probability` 列。
3. 上传文件改为内存存储（或 `try/finally` 保证删除），不再写入 `uploads/`。
4. 处理汇总响应头 `X-Categorize-Summary`（设计决定 14），包括未输出的转入（设计决定 16）和重复导入提示（设计决定 18）。
5. README 写明日常流程：随时上传 → 导入 MoneyWiz（重叠部分按默认 Clear & Reconcile）→ 搜索 `[Review]` 处理待确认。

**实现细节**（2026-11-23 起草）

- **每家银行一个分类器**：`classifyBatch` 现在整批只收一个分类器，而每家银行有各自的 ONNX 模型。改为传入 `classifierFor(bank)`，每个文件用自己银行的模型；评估传入一个按交易缓存预测结果的分类器（各银行的预测事先算好）。
- **`/upload` 接口**：`POST /upload`，multipart 字段 `files`（一个或多个文件；也接受旧的单个 `file` 字段）。不再读 `bank`、`account` 查询参数：每个文件的账户和银行由 `identifyStatement` 从内容和原始文件名得出（multer 的 `originalname`）。multer 改用内存存储，单个文件上限 5 MB、一次最多 20 个，超过返回 400；不再写 `uploads/`，`uploads/` 目录和 `.gitignore` 条目删掉。
- **处理流程**（纯函数 + 边缘 I/O）：每个文件识别 → 解析 → 同一账户的多个文件按天合并（与 labeller 相同的 `mergeByDay`，移到 core 共用；否则重叠的日子在同一个 CSV 里写两遍，转账也会重复）→ `classifyBatch`（配置文件在启动时读一次，和现在一样；改了配置或历史要重启）→ 生成 CSV 和汇总。识别或解析失败的文件不处理，列在汇总里；其余照常。没有一个文件能处理时返回 400 和汇总，不返回空 CSV。上传本身出错（超过上限、multipart 格式错误）也返回 400 和 JSON，日志只记错误代码。
- **MoneyWiz CSV**（新模块 `src/money-wiz/`，替换 `money-wiz-file-generator.ts`、`categorizer.ts`、`types.ts`，不再用 `xlsx`，改用 core 的 `formatCsv`，依赖少一个）：
  - 列：`Account`、`Transfers`、`Description`、`Payee`、`Category`、`Date`、`Time`、`Amount`、`Currency`（与现在相同，去掉 `Probability`）。不写 `sep=,` 行（现在也不写，导入正常）。
  - `Date` 为 `YYYY-MM-DD`；`Time` 为 `9:00 AM`、`Currency` 为 `NZD`（不变）；`Amount` 用 `amountToCents` 规范成 `-12.34`（Kiwibank 的 `- 12.34` 也统一）。
  - 普通行：`Category`；转账：`Transfers` 为对方账户、`Category` 留空；不输出的转入不写；待确认：`Category`、`Transfers` 留空，`Description` 按下面的文字。
  - 行的顺序：按上传文件的顺序，文件内按流水原来的顺序。
- **待确认的 `Description`**（英文、只用 ASCII，非 ASCII 字符替换为 `?`，以 `[Review]` 开头）：
  - 有类别建议：`[Review] Suggested: <类别> (<history|onnx> <百分比>)`；
  - 转出、多个候选：`[Review] Possible transfer -> A / B (change to transfer)`；
  - 转入、候选里有非上传账户或不确定：`[Review] Possible transfer from A / B (delete if imported from A / B)`；
  - 只会是转账的 Tran Type、没有候选：转出 `[Review] Possible transfer (change to transfer)`，转入 `[Review] Possible transfer from another account (delete if imported from it)`；历史里有类别时附在后面（`; Suggested: ...`），转账提示在前，免得照着类别改、把已经由对方转出生成的转入再记一次；
  - 没有建议（分类器失败等）：`[Review] No suggestion`。
  - 每种原因的文字只在一处定义（`src/money-wiz/`），单元测试覆盖每种 `ReviewReason`。
- **汇总 `X-Categorize-Summary`**（JSON，ASCII）：
  - `files`：每个文件的账户（或 `error`，不含文件名，因为文件名可能含账号）、行数；
  - `sources`：写进 CSV 的各来源笔数；`transfers`：转出数、配对数、作为待确认输出的转入数（有候选账户或 Tran Type 只会是转账）；`leftOut`：未输出的转入按对方账户计数（候选不止一个时记为 `one of the uploaded accounts`）；
  - `warnings`：数据源警告、`classifier-failed`、所有日期的日都 ≤ 12（导入时日期格式要选对）；`hints`：固定的导入提示（日期格式选 YYYY-MM-DD；重叠时 MoneyWiz 提示重复，默认 Clear & Reconcile；未输出的转入要确认对方账户的转出已经或将会导入）。
  - `warnings` 还包括：不是 UTF-8 的文件（按序号和账户）、同一账户重叠的文件合并掉的行数。
  - 超过 4 KB 时依次去掉 `hints`、`files` 细节，最后只留文件计数，并带 `"truncated": true`（上传失败时响应体和命令行仍有完整汇总）。CORS 加 `exposedHeaders`，浏览器端也能读。
- **日志**：每次上传只打印文件数、各来源计数和警告，不打印账户名以外的内容。
- **试用方式**（2026-11-23 决定）：Discord 入口要到阶段 6。在那之前用命令行脚本 `yarn workspace js-bank-statement-categorizer categorize <文件或目录...>`，它和 `/upload` 用同一个函数，把 CSV 写到 `agent-context/money-wiz-<UTC 时间到秒>Z.csv`（不覆盖之前的结果），把汇总打印出来。相对路径从仓库根目录算起（`yarn workspace` 在包目录运行脚本，`INIT_CWD` 也指向包目录）；目录表示其中直接包含的 `.csv`（不分大小写，不进子目录），这样带账号的文件名不会出现在命令行和 yarn 的回显里。读不了的参数只报序号和错误代码（路径可能含账号），其余照常处理。也可以用 `curl -F files=@...` 调 `/upload`。
- **Slack bot**：GCP 版本冻结不动。本地 Slack bot 仍然发送单个 `file` 和查询参数，新接口忽略这些参数、照样处理，所以不用改；下线前不再维护。

**验收标准**

- CSV 生成的单元测试覆盖三种行：普通、转账、待确认；以及多账户合并。
- 处理汇总的单元测试覆盖：各来源计数、未输出的转入分组、缺失 `history.json`、未知账户、文件识别失败、日期都 ≤ 12 号的警告、超过 4KB 时截断。
- 你用一个月全账户的 CSV 实际导入 MoneyWiz 一次：类别、转账（无重复、余额正确）、未分类都显示正确，待确认交易的 `Description` 可见且能搜索到 `[Review]`；再上传一份与之日期重叠的流水并导入，MoneyWiz 只把重叠部分列为重复，导入后没有重复交易。
- （从阶段 2b 移来）你本人把同一段时间的流水分两批上传（先一个账户、再另一个账户），都导入 MoneyWiz，检查转账没有重复、余额正确。

### 阶段 4：本地 LLM 分类器

状态：已完成（2026-11-26，commits `c09d0c6`、`df74c00`）。你本人验收（2026-11-25～26）：开着 Ollama 上传 11/24 前后的新流水（ANZ、ASB 6 个账户）并导入，日常消费账户全部正确；第 3 层只用到 2 笔（1 笔待确认，LLM 和 ONNX 意见不同），新商家少，方案 C 的效果要以后再看。储蓄账户余额不对，原因不在本工具：你以前隔一段时间手动调余额，最后一次调整之后的利息和预扣税没记（ASB Budget、ASB Pool、ANZ budget、ANZ regular income、Kiwibank saving、Kiwibank reserver）。用 `categorize` 处理这些账户的流水，只导入利息和预扣税（银行规则分类），差额逐笔对上，所有账户余额都与银行一致。

1. `Classifier` 接口，`OllamaClassifier` 实现（~~JSON schema~~ 提示里要求 JSON 并严格解析、输出规范化与校验、按商户键去重、单次超时与总截止时间）。
2. 第 3 层组合：ONNX 和 Ollama 一起判断，规则见“第 3 层组合”（2026-11-24 改，原为降级链 Ollama → ONNX → 待确认）。
3. 在商户分组测试集上比较 ONNX 与 Ollama，并跑一次时间切分看端到端结果。

**实测**（2026-11-23，本机 Ollama 0.40.3，`qwen3.6:35b` nvfp4，MLX runner，64 GB 内存；只用虚构交易）

- 这个模型在 MLX runner 上不支持结构化输出：`format` 设为 `"json"` 或 JSON schema 都返回 501 `structured output is unavailable`。
- 只在提示里要求返回 JSON：6 笔虚构交易都返回合法 JSON，类别都在列表里；交易里夹带的指令没有生效。关闭思考时每笔 0.2–0.8 秒（系统提示约 400 token，前缀被缓存）；打开思考时 1.5–20 秒，结果没有更好。
- 模型不认识部分本地商家：虚构的健身房名被判为 `Automobile > Maintenance`，而且 `confident: true`。`confident` 不能完全相信，由评估衡量。
- 商户分组测试集约 200 个商户键（ASB 约 148、ANZ 约 47、Kiwibank 约 4），时间切分约 150 个；串行请求几分钟能跑完。

**实现细节**

- **回复格式**：不用 `format`；系统提示要求只回 `{"category": "...", "confident": true|false}`。解析容忍前后空白和 Markdown 代码块，其余都算格式错误。备选（未采用）：换成同一模型的 GGUF 版本以支持 schema（另需约 20 GB）；评估中格式错误超过 2% 时再考虑。阶段 4 只用已有的 `qwen3.6:35b`（2026-11-24 决定），比较其他模型见 Backlog。
- **分类器接口**（`src/classifiers/`）：
  - `classify(transactions, context)`：`ClassifyContext = { account, notes?, categories, examples }`，`examples` 是类别 → 商户名。由流水线从配置和历史生成（纯函数）；ONNX 忽略它。
  - 每笔的结果可以缺：`predictions: (ClassifierPrediction | undefined)[]`。缺表示这个分类器没给出结果（超时、截止、连接失败、格式错误）。整体失败仍返回 `{ ok: false, error }`。
  - `ClassifierPrediction` 带来源：ONNX 是 `{ source: 'onnx', category, probability }`；Ollama 是 `{ source: 'llm', category, confident }`。
- **第 3 层组合（方案 C，2026-11-24）**，在 `src/pipeline/`（纯函数决定每笔的结果）。每个账户的待分类交易一次交给 ONNX，一次交给 Ollama（配置了才问；按商户去重）。两者的类别都经完整规范化并校验，不在 `categories.json` 中的当作没有答案。ONNX“有把握”指概率达到阈值，LLM“有把握”指 `confident: true`：

  | ONNX | LLM | 结果 |
  |---|---|---|
  | 有把握 | 没有答案、没把握或类别相同 | 采用 ONNX（`onnx`） |
  | 有把握 | 有把握、类别不同 | 待确认（`classifiers-disagree`） |
  | 没把握或没有答案 | 有把握、类别与 ONNX 相同 | 采用（`llm`，表示 ONNX 没把握、LLM 给出同一类别） |
  | 没把握 | 其他 | 待确认（`low-confidence`） |
  | 没有合法答案 | 任何 | 待确认，保留 ONNX 的原因（`classifier-failed` / `invalid-category`），LLM 有合法答案时作为建议 |

  - 待确认的建议最多两条，LLM 的在前，类别相同时合成一条：`[Review] Suggested: Leisure > Fitness/Sport (llm) / Food & Dining > Dining/Eating Out (onnx 60%)`，`(llm, unsure)`，`(llm, unsure; onnx 40%)`。
  - 没配置 Ollama、Ollama 不可用或超过截止时间 → 结果与只用 ONNX 完全相同，处理汇总里有警告（没配置时为 `Ollama not configured (OLLAMA_URL, OLLAMA_MODEL): ONNX only.`）。没有 `categories.json` 时不问 Ollama（答案无法校验）。ONNX 和 Ollama 同时请求。
  - 第 3 层的依赖由调用方按银行提供：`{ classifier: ONNX, secondOpinion?: Ollama }`；Ollama 在一次上传内共用（去重和截止时间按整次上传）。
  - `Source` 加 `llm`，处理汇总的来源计数随之出现 `llm`。
- **`OllamaClassifier`**（`src/classifiers/ollama/`）：
  - 提示（纯函数）：系统提示 = 说明 + 类别列表 + 该账户的 `notes` + 例子；用户消息 = 一笔交易的 JSON `{ payee（去掉 4 位以上的数字串，即账号和卡号）, memo（去掉数字）, type, amount }`，不含账号、日期。同一账户的系统提示不变，Ollama 能复用前缀缓存。
  - 例子：取自 `history.json` 中该账户的类别计数，每个类别取笔数最多的 3 个商户，只用商户键的 payee 部分（不带对方账号）。
  - 类别说明（`categories.json` 的 `description`）写在类别列表里，账户 `notes` 单独一行。说明和 notes 都用英文。说明由你维护；初稿（23 个易混类别和 ASB Functor 的 notes）经你确认后于 2026-11-25 写入 `config/`。
  - 请求：`POST {OLLAMA_URL}/api/chat`，`stream: false`、`think: false`、`temperature: 0`；用 Node 内置 `fetch` 和 `AbortSignal.timeout`，不加依赖。
  - 同一次上传内按（账户，商户键）去重（没有商户键的行按 Payee 和 Memo 原文去重），串行请求。单次超时 30 秒；**总截止时间按整次上传计算**（不是每个文件），从第一次请求 Ollama 开始计时，默认 3 分钟，时钟注入以便测试；截止后剩下的商户只用 ONNX 的结果。
  - 连接失败（拒绝连接、找不到主机）或 HTTP 错误（例如模型不存在，会重复出现）后，本次上传不再请求 Ollama；超时和格式错误只影响那一个商户。不重试。
  - 类别经完整规范化后不在 `categories.json` 中 → 待确认（`invalid-category`）。
- **配置**：`OLLAMA_URL` 和 `OLLAMA_MODEL` 都设置才启用，否则只用 ONNX；`OLLAMA_TIMEOUT_MS`（默认 30000）、`OLLAMA_DEADLINE_MS`（默认 180000）。启动日志只写是否启用和模型名；启动时不探测 Ollama（它可能稍后才启动）。
- **每次请求重新读取配置**：设计决定 3 写的是 `notes` “随时可改，下次请求生效”，但阶段 3 的服务只在启动时读取一次。改为每次上传重新读取 `config/` 和 `history.json`（都很小）；读取失败照旧按缺失或校验失败降级。
- **处理汇总和日志**：警告 `Ollama unavailable: N merchant(s) of <账户> not classified by Ollama.`、`Ollama deadline reached: …`、`Ollama timed out on N merchant(s) of <账户>.`、`Ollama gave N unreadable replies for <账户>.`。日志只记计数和耗时；提示、商户名、回复原文都不进日志。
- **评估**：设置了 `OLLAMA_URL` / `OLLAMA_MODEL` 时，`eval-all` 在商户分组测试集上另外报告：Ollama 单独（比较模型用）和组合后的结果，按账户给出对 / 错 / 待确认、待确认行中任一建议正确的笔数、格式错误数、平均和总耗时；时间切分用组合规则跑一次端到端。没有设置时照旧，报告注明 Ollama 未评估。
- **测试**：模拟 `fetch`，覆盖合法回复、代码块包裹、非法类别、格式错误、HTTP 错误、超时、连接失败后不再请求、总截止时间、同一商户只请求一次；组合规则覆盖上表每一行，以及 LLM 非法类别、ONNX 失败、没有第二意见；待确认文字覆盖一条、两条和合成一条的建议。

**评估结果**（2026-11-24，商户分组测试集，对 / 错 / 待确认的行数；沿用 2026-11-23 的切分和 ONNX 模型）

| | ANZ go（183） | ASB Functor（571） | Kiwibank free-up（86） |
|---|---|---|---|
| 只用 ONNX | 151 / 9 / 23 | 178 / 27 / 366 | 73 / 6 / 7 |
| 只用 Ollama，没有类别说明 | 47 / 38 / 98 | 424 / 126 / 21 | 4 / 79 / 3 |
| 只用 Ollama，加类别说明初稿 | 26 / 39 / 118 | 436 / 88 / 47 | 73 / 4 / 9 |
| ONNX 没把握时采用有把握的 LLM 答案（方案 B） | 152 / 25 / 6 | 447 / 119 / 8 | 73 / 6 / 7 |
| A+：ONNX 有把握用 ONNX，没把握时两者一致才采用 | 151 / 13 / 19 | 275 / 37 / 262 | 73 / 6 / 7 |

- 原决策规则（Ollama 准确率比 ONNX 高 10 个百分点且待确认 ≤ 20%）三家银行都没达到。
- LLM 的错误大多是你的记账习惯：`Housing > Mortgage` 判成 `Mortgage lump sum`（Kiwibank 73 笔，同一商户），`Company cost` 判成 `Digital > Apps`，`Groceries` 判成 Dining。类别说明能改善一部分（Kiwibank 的错误从 79 笔降到 4 笔）。
- ONNX 没把握的行上：ASB 369 笔中 LLM 的类别对了 269 笔（ONNX 自己的最佳猜测对了 119 笔）；两者相同的 107 笔中 97 笔是对的。ANZ 这类行只有 23 笔，LLM 只对了 1 笔。
- 速度：每个商户 0.3–0.5 秒；约 200 个商户没有一个回复无法解析。
- A+ 的问题：待确认行只写 LLM 的建议时，ANZ 建议正确的比例从 30% 降到 5%；ONNX 有把握却判错时不会问 LLM。
- ONNX 有把握的行上，LLM 有把握地给出不同类别：ASB 26 笔（其中 ONNX 错 16 笔，LLM 对 11 笔），ANZ 33 笔（ONNX 错 7 笔），Kiwibank 0 笔。即“不一致就待确认”能拦下 23 笔悄悄判错，代价是 36 笔对的也要确认。
- **用真实的新商户验证**（阶段 3 的两批 11/07–11/23 流水，88 笔，以 2026-11-24 导出的账本 `data/raw/moneywiz-latest.csv` 为标准答案，历史不刷新）：只用 ONNX 自动判对 51、判错 11，待确认中建议对 4、不对 3，转账 17 笔全对；A+ 几乎相同（52 / 11 / 3 / 3）。判错的 11 笔中 7 笔是健身房和服装，ONNX 有把握地判成 Dining；LLM 对这 7 笔都有把握，6 笔与账本相同，1 笔把 `Clothing > Accessories` 判成 `Clothing > Clothes`。
- 结论：采用方案 C（2026-11-24 决定）：两者一起判断，有把握地不一致就待确认，建议两条都写。

**方案 C 的结果**（2026-11-24，用类别说明初稿，在 scratchpad 的配置副本上跑；`config/` 未改）

| 商户分组集 | ANZ go（183） | ASB Functor（571） | Kiwibank free-up（86） |
|---|---|---|---|
| 只用 ONNX：对 / 错 / 待确认，准确率，待确认中建议对 | 151 / 9 / 23，94.4%，7 | 178 / 27 / 366，86.8%，119 | 73 / 6 / 7，92.4%，3 |
| 方案 C，三次运行 | 126–127 / 4–8 / 49–52，94.0–96.9%，35–37 | 262–263 / 20–24 / 284–289，91.6–92.9%，212–215 | 73 / 6 / 7，92.4%，6 |

- 同样的输入，LLM 每次的回答略有不同（temperature 0 下仍有波动），ANZ 的准确率在只用 ONNX 上下浮动（一次低 0.4 个百分点），悄悄判错的笔数每次都更少；验收标准因此放宽为“不低于只用 ONNX 减 1 个百分点”，三家银行每次都达到。
- 时间切分（完整流水线）：ANZ go 与只用 ONNX 相同；ASB Functor 总体 74.1%（只用 ONNX 74.7%），待确认 35 笔（34 笔），其中 8 笔是 `classifiers-disagree`。
- 阶段 3 的两批流水与账本对比：自动判对 52、判错 3，待确认中建议对 12、不对 2，转账 17 笔全对（只用 ONNX：51 / 11 / 4 / 3）。健身房和服装 7 笔都进了待确认，6 笔的第一条建议与账本相同，1 笔为同一大类。第 1 批（3 个 ASB 文件）约 4 秒。
- Ollama 连不上时结果与只用 ONNX 相同，汇总有 `Ollama unavailable` 警告；没配置时有 `Ollama not configured` 警告。
- 每个商户 0.3–0.5 秒；没有回复无法解析。

**验收标准**

- ~~决策规则：Ollama 准确率比 ONNX 高至少 10 个百分点，且待确认比例 ≤ 20%，则采用 Ollama 作为主分类器~~：没达到，结果和讨论见“评估结果”，改为方案 C（2026-11-24）。ONNX 和它的训练流程保留。
- 方案 C 在商户分组测试集上，每家银行：自动采用部分的准确率（不含待确认）不低于只用 ONNX 时减 1 个百分点（LLM 每次回答有波动，2026-11-24 由“不低于只用 ONNX 时”放宽）；悄悄判错的行数少于只用 ONNX 时（Kiwibank 可以相同）；待确认行中任一建议正确的比例不低于只用 ONNX 时。
- 评估报告包含平均耗时和总耗时；一个月的流水在总截止时间内完成。
- 关掉 Ollama 后服务仍能生成 CSV，结果与只用 ONNX 相同，处理汇总中出现警告。
- 单元测试用模拟的 HTTP 响应覆盖：合法输出、非法类别、格式错误、超时、连接失败、总截止时间、去重。
- 评估中 Ollama 的格式错误不超过 2%。
- 你用真实的一个月流水跑一次，看结果。
- 阶段 3 验收中被 ONNX 判错的新商家（健身房 → `Leisure > Fitness/Sport`，服装品牌 → `Clothing`，都被判成 Dining）：用阶段 3 的两批流水重跑（历史不刷新），这 7 笔都进待确认，建议里有账本中的类别或同一大类的类别；与账本对比，悄悄判错的行数少于只用 ONNX 时。

### 阶段 5：server 包、本地部署和网页客户端用的 API

状态：已完成（2026-11-29，commits `17a0c49`、`e566d03`）。容器里在真实数据上试过：`/api/categorize` 的结果与 CLI 相同并保存了流水，`/api/history` 用当前账本更新成功（备份到 `data/backups/ledger/`，历史与 `yarn refresh-history` 一致）。你本人验收：手机访问 Mac 的 3001 端口连不上（端口只映射到 `127.0.0.1`）。

方向（2026-11-28 决定）：不用 Discord 等外部聊天工具，改为单独的本地网页客户端（阶段 6），新建的 `packages/server` 做服务端。网页只做两件事：上传多家银行的流水、下载给 MoneyWiz 的 CSV；上传 MoneyWiz 导出的账本、更新历史。改类别和确认交易都在 MoneyWiz 里做，账本始终是标准答案，网页不改单行。流水和账本都不离开本机。

1. **包的职责和依赖**（2026-11-28 决定，方案 A）：

   ```
   web-client ──HTTP──▶ server ──▶ categorizer ──▶ core
                          └──────▶ labeller ─────▶ core
   ```

   - `packages/server`（新包）：组装层。HTTP 路由、两个用例（`categorizeStatements`：分类并保存流水；`refreshHistory`：换账本、打标签、生成历史）、存储接口的文件实现、读取配置和环境变量。Express、multer 和现在的 `/upload` 从 categorizer 移过来。
   - categorizer、labeller：库加 CLI，不认识 HTTP，也互不依赖。categorizer 导出分类（`categorizeFiles`）和生成历史；labeller 导出打标签。现有 CLI 照常可用。
   - 库入口：两个包的 `src/index.ts` 只导出公开 API，`main` / `types` 指向 `dist/`。categorizer 现在的 `main`（`dist/index.js`）是 Express 服务入口，导入就会启动服务器，移到 server 后删掉；labeller 现在没有 build 脚本、`types` 和 `tsconfig.build.json`（`main` 指向不存在的 `index.js`，CLI 用 ts-node 运行），要补上。server 的 jest 把 core、categorizer、labeller 都映射到各自的 `src/`（和现在映射 core 的做法一样），测试不需要先构建。
   - core 不变，`accountSlug` 从 labeller 移入 core（server 保存流水和 labeller 找目录用同一个函数）。
   - 打标签和生成历史拆成纯函数（输入流水 / 账本行 / labelled 行和类别，输出结果），读写文件留给调用方：labeller 的 CLI、categorizer 的 `build-history` CLI 和 server 各自负责 I/O。
   - 存储接口在 server 里定义：`StatementStore`（保存一份流水）、`LedgerStore`（读、备份并替换账本）、`HistoryStore`（读写 labelled 和 `history.json`），现在用文件实现，以后上云加一个实现即可，用例不改。
   - 模型目录：增加 `MODELS_DIR` 环境变量（默认仍是 categorizer 的 `models/`），容器里只读挂载仓库的 `models/`，`train-production` 之后重启容器即可用上新模型，不用重建镜像。
   - Lerna 的包范围从 `packages/js-*` 改为包含 `server`（阶段 6 再加 `web-client`），`lerna run build` 按依赖顺序构建。
2. **接口**（JSON，路径前缀 `/api`；契约写在 `docs/server-api.md`，客户端照它开发；`/upload` 保留到 Slack 下线）：
   - `GET /api/status`：配置和历史的加载状态（与启动时打印的一致）、Ollama 是否配置及模型名。只含计数和账户名。
   - `POST /api/categorize`：multipart 字段 `files`（多个流水）。返回 `{ summary, csv }`：`summary` 与 `X-Categorize-Summary` 同一结构，但不截断；`csv` 是 MoneyWiz CSV 文本，客户端存成文件下载。没有任何文件能处理时返回 400 和汇总。
   - `POST /api/history`：multipart 字段 `ledger`（一份 MoneyWiz 全账户导出）。依次：校验 → 替换账本 → 打标签 → 生成历史，返回每个账户的匹配计数（与 labeller 打印的一致）、历史前后的账户数 / 商户数 / 行数，以及错误（例如账本里有 `categories.json` 没有的类别，逐个列出）。
   - 错误和汇总一律不含文件名、账号、商户名、金额，与日志脱敏一致（ANZ、Kiwibank 的文件名以账号开头）。
   - **防跨站请求**：只绑定本机挡不住你浏览器里打开的其他网页用表单 POST 到 `localhost`（简单请求不做跨域预检），可能替换账本或往 `data/raw/` 写垃圾。写数据的接口（`/api/categorize`、`/api/history`）要求自定义请求头 `X-Accountant-Client: 1`（带自定义头的跨域请求会先预检，服务端不放行），并检查 `Origin`（有的话）只能是本机地址；不满足返回 403。所有 `/api` 接口（包括 `GET /api/status`）都检查 `Host` 只能是本机地址，防 DNS rebinding 读到状态。`/upload` 不写数据，保留给 Slack bot，不加。
   - 上传大小：流水沿用每个文件 5 MB、最多 20 个；账本单独限 20 MB（现在约 550 KB，每年约增长 250 KB）。写进接口文档。
3. **保存上传的流水**：`/api/categorize` 每次把识别出账户**且解析成功**的流水保存到 `data/raw/<账户目录>/`（2026-11-28 决定：自动保存，不提供开关）；解析失败的不保存，否则这个账户以后每次打标签都会失败。目录名用 `accountSlug`，目录不存在时创建；目录名不以该账户的银行前缀开头时（labeller 靠前缀选解析器、靠 slug 找账户，账户名不以银行名开头就会这样）不保存，加一条警告。文件名 `upload-<内容 SHA-256 前 16 位>.csv`，不用原文件名（ASB 都叫 `Export.csv`，ANZ / Kiwibank 的含账号）：不同内容不会互相覆盖，内容相同的重复上传落到同名文件（已存在就不再写）。实现时去掉了原定的时间部分：带时间的话，同一份流水隔天再传就会多存一份，与“同名去重”矛盾；也不需要读时钟。写临时文件后原子改名。重复或日期重叠的上传无害：labeller 按天合并（设计决定 2）。汇总增加 `saved`（保存的文件数）。保存失败只加一条警告，CSV 照常返回。不是 UTF-8 的流水不保存（存下来的会是带替换字符的文本，以后的历史会学到坏掉的商户名），加一条警告。
4. **更新历史**：
   - 校验：能解析、有 `Account`、`Category`、`Date` 等列、日期是 `YYYY/MM/DD`（否则提示导出时选这个格式）、至少有一笔交易。不合格时什么都不改。
   - 日期范围：按账户比较。`raw/` 里有流水的每个账户都必须在新账本里，且起始日期不晚于旧账本中这个账户的起始日期，否则拒绝，什么都不改，说明账户和两边的起始日期并提示导出全部账户、全部日期；没有旧账本（第一次）时不检查。（审查后由“只比较全局最早日期”改为按账户：只缺一部分账户或某个账户只剩近期时，全局最早日期照样通过。）账本里只有金额读不出的行不整份拒绝，只让那个账户在打标签时失败（labeller 原本的设计）；日期格式错误才整份拒绝。不和 `data/raw/` 里的流水比：流水常常比账本早开始几天（例如 ASB 流水从 2025-01-01、账本从 2025-01-02），会误拒完整的账本。例如误传“最近 90 天”的导出，打标签只能对上 90 天，`history.json` 会从约 4000 行掉到几百行，而接口仍报成功。返回结果突出历史行数的变化。
   - 旧的 `raw/moneywiz.csv` 先移到 `data/backups/ledger/moneywiz-<UTC 时间到秒>Z.csv` 备份，再原子写入新账本（2026-11-28 决定）。备份不放在 `raw/`（AGENTS.md：`raw/` 下只有流水目录和 `moneywiz.csv`），不自动清理。现有的两份手动备份（`raw/moneywiz-2026-11-23.csv`、`raw/moneywiz-2026-11-24.csv`）也移过去（你已同意）。
   - 中途失败：先在内存里给所有账户打标签、生成历史，全部成功后才备份并替换账本、写 labelled 文件和 `history.json`；任何一步失败都什么都不改，返回每个账户的结果和 “Nothing changed: …”（审查后由“账本已替换、历史未更新也允许”改成这样）。`raw/` 里有、账本里还没有的账户（新账户）跳过并在结果里标为 `skipped`，不让整次更新失败。替换账本时先写新文件、复制旧账本做备份（重名加 `-1`、`-2`，不覆盖），再改名覆盖，`raw/moneywiz.csv` 任何时候都在。
   - 更新历史是同步执行的，Node 单线程下两次更新（或更新与保存流水）不会交错写文件，所以没有做原定的进程内标志和 409（那个分支永远走不到）；以后改成异步时再加。代价是更新期间（几秒）服务不响应其他请求。服务每次上传重新读历史，更新完不用重启。
   - 重新训练 ONNX 不在网页里做，仍用 `train-production` CLI。
5. **Docker**：
   - `packages/server/Dockerfile`：一个多阶段构建 core、labeller、categorizer 和 server，不依赖 base 镜像。根目录的 Dockerfile（base 镜像）留着，Slack bot 的 Dockerfile 还 `FROM base`，Slack 下线时一起删；句向量模型在构建时下载进镜像；categorizer 的 `models/` 也打进镜像作为默认，compose 把仓库的 `models/` 只读挂载到 `MODELS_DIR` 覆盖它。
   - `docker-compose.yml`：服务 `server` 不映射宿主机端口，只在 compose 网络里给客户端访问；挂载 `config/` 只读、`data/` 读写（保存流水、写 labelled 和 `history.json`）；`OLLAMA_URL=http://host.docker.internal:11434`、`OLLAMA_MODEL` 从 `.env` 读；`extra_hosts: ["host.docker.internal:host-gateway"]`（Docker Desktop 本来就有这个名字，加上后换到 Linux 也能用，那时 Ollama 还要监听非本机地址）；`restart: unless-stopped`；`stop_grace_period: 200s`。阶段 6 再加入客户端服务。
   - 使用说明写明：Docker Desktop 设为开机启动，否则 Mac 重启后服务不在。
   - 本阶段为了验收，临时把 `server` 映射到 `127.0.0.1:3001`；阶段 6 改为只由客户端代理访问。
6. **运行**：SIGTERM 时停止接收新请求，等进行中的请求完成再退出，最多 190 秒（开着 Ollama 的一次上传最长约 180 秒；`docker compose down` 默认只等 10 秒，所以 compose 设 `stop_grace_period: 200s`）；日志输出到 stdout；检查所有日志和错误响应，`error.message` 可能带出内容的地方改为固定文字。
7. 部署 GCP 的 workflow 只能手动触发，改 Dockerfile 不会触发部署；照旧不触发。本地 Slack bot 改为调用 server 的 `/upload`（地址由 `CATEGORIZER_API_URL` 决定，代码不用改）。
8. 文档：`docs/server-api.md`；`AGENTS.md` 的包结构、命令和架构；`docs/overview.md` 的图。

**验收标准**

- `docker compose up -d` 后容器启动，日志打印配置、历史和 Ollama 的状态；没有请求在处理时 `docker compose down` 几秒内正常退出。
- 用 curl 调 `/api/categorize` 上传一批真实流水：返回的 CSV 与 CLI 的结果相同（Ollama 回答的波动除外）；流水保存到对应的 `data/raw/<账户目录>/`；容器里能连上宿主机的 Ollama（汇总没有 Ollama 警告）。
- 用 curl 调 `/api/history` 上传一份真实账本：旧账本已备份到 `data/backups/ledger/`，历史更新，返回的计数与 `yarn refresh-history` 一致；上传日期格式不对的账本、或只含最近 90 天的账本时什么都不改并返回原因。
- 不带 `X-Accountant-Client` 头、或 `Origin` 不是本机的写请求返回 403。
- 训练出新模型后只重启容器就用上新模型。
- 现有 CLI（`categorize`、`label-bank-statement`、`build-history`、`refresh-history`、`eval-all`）结果不变。
- categorizer 和 labeller 不依赖 Express，也互不依赖；server 只通过它们的包入口使用它们。
- 从局域网其他设备访问不了端口。
- 日志、错误响应和汇总里没有文件名、账号、商户名、金额。
- 用例用内存实现的存储和模拟的分类器做单元测试；接口有测试；`docs/server-api.md` 写好。

### 阶段 6：网页客户端

状态：已完成（2026-12-02，commits `d080a7b`、`139c765`）。你本人验收通过（2026-12-02）。实现说明：客户端在 http://localhost:8080（nginx 用非 root 的 `nginxinc/nginx-unprivileged` 镜像，监听 8080）；server 不再映射到宿主机，只经客户端代理访问，Slack bot 的 `/upload` 也经 nginx 转发（`CATEGORIZER_API_URL=http://localhost:8080`）；页头的 Ollama 状态由 server 实际探测（`/api/status` 增加 `reachable`），没配置、连不上、正常三种分开显示；`OLLAMA_URL=`（空）可关掉 Ollama；响应类型按接口文档在客户端单独写一份，不依赖 server 的代码；`.svelte` 文件没有用 prettier 格式化（要再加 `prettier-plugin-svelte`），类型由 `svelte-check` 检查；nginx 加了只允许本站文件的 Content-Security-Policy。

1. 新包 `packages/web-client`：Svelte 5 + Vite + Pico.css，TypeScript；不用 SvelteKit（服务端是 server）；不用 UI 组件库，页面特有的样式写在组件的 `<style>` 里（2026-11-28 决定）。界面用英文。
2. 两个页面：
   - **Categorize**：拖入或选择多个流水 → 显示每个文件识别到的账户（按“第几个文件”，不显示文件名）、汇总（各来源笔数、转账、未输出的转入、警告、导入提示）→ 下载 `money-wiz-<UTC 时间到秒>Z.csv`。处理期间显示进行中（Ollama 最多 3 分钟）。
   - **Update history**：选择 MoneyWiz 导出的账本 → 更新 → 显示每个账户的匹配计数、商户数前后变化和错误。页面写明导出要求（所有账户、日期格式 `YYYY/MM/DD`）。
   - 页头显示 `/api/status`：配置是否加载、Ollama 是否开启；请求失败时明确显示 “Server not reachable”（例如 Docker Desktop 没启动）。
   - 所有写请求带 `X-Accountant-Client: 1` 头（阶段 5 的防跨站请求）。
3. 调接口、格式化汇总等逻辑写成普通 TypeScript 函数，单独测试（Vitest）；组件只负责展示。
4. 部署：构建出的静态文件由 compose 里的 `web-client` 服务提供（nginx），`/api` 转发给 `server`，代理超时不少于 5 分钟；`client_max_body_size 100m`（nginx 默认只收 1 MB；流水最多 20 个、每个 5 MB，加上账本）；`proxy_set_header Host $host`（原样传下 `Host`，否则 server 的本机地址检查会拒绝客户端的请求）；只有它映射到 `127.0.0.1`。页面和 API 同源，不需要 CORS。
5. 处理结果不在服务端保存，只留在浏览器里，关掉页面就没了。

**验收标准**

- `docker compose up -d` 后在浏览器打开客户端，你本人用一个月的真实流水生成 CSV 并导入 MoneyWiz，余额正确；在 MoneyWiz 里处理完后导出账本，用网页更新历史成功。
- Ollama 关掉时页头和汇总都有提示，CSV 照常生成。
- 从局域网其他设备访问不了。
- 之后下线 Slack bot 和 GCP 部署（2026-11-28 决定），单独提交（阶段 7）。

### 阶段 7：下线 Slack bot 和 GCP 部署

状态：已完成（2026-12-03，commits `d4a054e`、`9454679`）。你完成了仓库外的清理（GCP、GitHub secrets、Slack app、`.env`，2026-12-03）。

网页客户端已经验收（阶段 6），Slack bot 和 GCP 上的旧版本不再需要。只删除，不加新功能。

1. 删除 `packages/js-slack-bot`（Slack Bolt 应用、它的 Dockerfile 和 `.env.example`）。
2. 删除 GCP 部署：`.github/workflows/deploy-categorizer.yml`、`deploy-slack-bot.yml`；categorizer 的旧 `Dockerfile`（`FROM base`，早已不能构建）；根目录的 `Dockerfile`（base 镜像）；根 `package.json` 的 `build:image:*` 脚本。
3. server 删除 `POST /upload`，以及只为它存在的代码：`X-Categorize-Summary` 头（server 的 `SUMMARY_HEADER`、`AppDeps.encodeSummary`，categorizer 的 `encodeSummary` 和 `MAX_SUMMARY_BYTES`）、上传字段 `file`（只留 `files`）。`AppDeps.categorize` 只被 `/upload` 用，一并删除；`categorizeStatements` 照旧在组合根里拿到 `categorizeFiles`。
4. 网页客户端的 nginx 删除 `location = /upload`。
5. 文档同步：`AGENTS.md`（包图、命令、架构、部署与过渡）、`README.md`、`docs/overview.md`、`docs/server-api.md`、`docs/categorizer-pipeline.md`、server、web-client 和 categorizer 的 README、categorizer 代码注释里的 `/upload`。PLAN 前面各阶段的历史记录不改。
6. `yarn install` 更新 `yarn.lock`（去掉 `@slack/bolt`、`google-auth-library` 等只有 Slack bot 用的依赖）。
7. 仓库外的清理由你来做（我没有这些权限，也不触发任何 workflow）：
   - GCP 控制台：删除 Cloud Run 服务（categorizer 和 slack-bot）、Artifact Registry 里的 `my-accountant-image-repo`、给 GitHub Actions 用的服务账号或 Workload Identity；不再用的话关掉整个项目以免计费。
   - GitHub 仓库设置：删除 Actions 的 secrets 和 variables（`SLACK_*`、`CATEGORIZER_API_URL`、`GCP_*` 等）。
   - Slack：在 api.slack.com 删除或停用这个 app。
   - 本机 `.env` 里只给 Slack bot 用的变量可以删掉（我不读 `.env`）。

**验收标准**

- 仓库里不再有 Slack、GCP、Cloud Run 和 `/upload` 的代码、配置和使用说明；只留说明它们已下线的记录（PLAN、AGENTS.md 的一句和 server 的 404 测试）。
- 所有包的测试、类型检查、prettier 和 `yarn lerna run build` 通过；`docker compose up -d --build` 后网页客户端照常生成 CSV、更新历史；server 的 `POST /upload` 返回 404，nginx 不再转发它（返回 405）。
- 你完成仓库外的清理。

### 阶段 8：依赖版本精确锁定

状态：已完成（2026-12-03，commits `953983f`、`f1e5df6`）。你本人验收通过（2026-12-03）。实现说明：
- npm：32 处改成 `yarn.lock` 里装的版本（计划写的 37 是按行数的估计），重装后每个包装的版本和改之前完全相同。
- 本机 Node 24.21.0 和 `engines` 不一致时 Yarn 1 拒绝安装；已用 nvm 装好 24.23.0（`nvm use` 按 `.nvmrc` 切换），nvm 的默认版本没动。
- `transaction-modeller`：本机镜像正好建在 `scipy-notebook:2026-11-16` 上（各层相同），就用这个标签。只锁 torch 不够：重建时 `filelock`、`regex` 也漂移了。改为把训练模型用的那个镜像的 `pip freeze`（`==` 的 21 行，conda 自带的包由基础镜像标签固定）存成 `constraints.txt`，安装时 `-c` 约束；重建后 `pip freeze` 与原镜像完全相同。apt 的 `build-essential`、`cmake` 只在构建时用、装完即删，没锁。
- 检查版本的测试没有按计划放在 core（审查指出 core 只管领域、不做 I/O），改放仓库根目录的 `tooling/exact-versions.test.ts`，用根目录的 jest（`yarn test:tooling`，`tooling/tsconfig.json` 做类型检查）。除了 `package.json`，还检查 `packageManager`、`engines`、`.nvmrc` 与所有 `node:` 镜像是同一个 Node 版本，以及所有基础镜像的标签是补丁版本或日期。Python 的约束文件不在测试里。
- `transaction-modeller` 的 `Dockerfile` 只写包名，版本只在 `constraints.txt` 一处；`--build-arg PIP_CONSTRAINTS=` 用于升级时装最新版本再重新生成。torch 仍是 `2.15.0+cpu`，和以前相同。
- `eval-all`（不开 Ollama）改前改后各跑一次：报告除耗时以外完全相同。

全局偏好要求每个依赖都写精确版本。现在 `package.json` 里有 37 处 `^`/`~`，Node 和 Yarn 没有固定，Docker 基础镜像只写到大版本或次版本，`transaction-modeller` 用的是 `latest`。安装已经冻结 lockfile（Dockerfile 里是 `yarn install --frozen-lockfile`），所以实际装的版本今天就是确定的；这一阶段让 `package.json` 和镜像标签也写明版本，以后升级是有意的改动。

1. **npm 依赖**：根目录和 6 个包的 `package.json` 里的 `^`/`~` 都改成 `yarn.lock` 里现在装的版本，**不升级**。`yarn.lock` 应该只有键名变化（`foo@^1.2.3` → `foo@1.2.5`），装的版本不变。
2. **Yarn 和 Node**：根 `package.json` 写 `"packageManager": "yarn@1.22.22"`（本机 corepack 现在用的就是这个版本）和 `"engines": { "node": "24.23.0" }`；加 `.nvmrc`（`24.23.0`），本机用 nvm 切到同一版本。
3. **Docker 镜像**，写到补丁版本：
   - `node:24-slim` → `node:24.23.0-slim`（今天 `24-slim` 指向的就是 24.23.0）；
   - `nginxinc/nginx-unprivileged:1.28-alpine` → `1.28.2-alpine`；
   - `transaction-modeller` 的 `quay.io/jupyter/scipy-notebook:latest` → 带日期的固定标签（实现时查本机现有镜像对应哪个标签，用同一个，免得训练环境变化）。它的 `pip install` 已经锁了版本，再加上现在没写版本、跟着 `sentence_transformers` 装进来的 `torch`（CPU 版）。
4. **防止再出现**：加一个测试，检查所有 `package.json` 的依赖都是精确版本（只有数字和点），放在 core 的测试里（它不依赖其他包，最先跑）。Dockerfile 不加自动检查，靠审查。
5. **文档**：AGENTS.md 的 Tooling 写明“依赖写精确版本，升级是单独的改动”和那条测试；README 的 Requirements 写 Node 版本。

**备选（未采用）**：Docker 镜像按 digest（`@sha256:...`）锁，最严格但不好读，补丁版本标签对个人项目够用。

**验收标准**

- 所有 `package.json` 里没有 `^`、`~`、`*`、`latest`；新测试通过，故意改回 `^` 时失败。
- `yarn install --frozen-lockfile` 通过，`yarn.lock` 里每个包装的版本和改之前相同。
- 所有包的测试、类型检查、prettier 和 `yarn lerna run build` 通过；`docker compose up -d --build` 后网页照常工作。
- `transaction-modeller` 镜像能构建，`eval-all` 的结果和改之前的基线相同。如果 torch 版本和以前不同，在这里记下差异。

### 阶段 9：网页客户端的界面改进

状态：已完成（2026-12-09，commits `48c1cdc`、`89ce969`）。你本人验收通过（2026-12-09，用真实流水分类并更新了历史）。实现说明：
- 偏离计划的一处：状态栏要标出配置文件的问题，但客户端不能去解析状态行的文字，所以 `/api/status` 加了 `files`（每个文件的 `loaded` / `missing` / `invalid`，来自 categorizer 新的 `sourceStates`）。只是新增字段，原有字段不变。
- 状态栏三个标签：Server、Ollama（模型名 / not answering, ONNX only / off）、配置和历史（都加载了，或者哪个文件缺失、无效；旧版 server 没有 `files` 时显示 unknown，不当作出错）。和计划第 2 点不同，标签上不显示历史的账户数和商户数：数字只在状态行文字里，客户端不解析文字，所以放在 Details 里（默认收起）。
- 处理中的提示：已用时间；只有 Ollama 正在响应时才加“最多约 3 分钟”。计时器是 `src/lib/stopwatch.svelte.ts`，两个页面共用。
- server 每次 `/api/status` 只读一次配置和历史文件，状态行和 `files` 来自同一次读取（categorizer 的 `statusReport`）。
- 结果：Categorize 是四张数字卡片（CSV 行数、待确认、转账、文件）加下载按钮，警告是黄色框，文件是表格，来源笔数收进可展开的一行，导入步骤编号；Update history 是成功或失败的提示框、三张卡片（带变化）和账户表格（±3 天的匹配数并进 Matched 列，窄屏放得下）。
- 截图用虚构数据：示例配置的账户改名为 `ASB Mock Company`、`Kiwibank Mock Everyday`（账户名要以银行名开头才保存流水），另起 server 用临时目录；截图在 `agent-context/ui-before/`、`ui-after/`。
- nginx 给 `manifest.webmanifest` 指定了 `application/manifest+json`（nginx 不认这个扩展名，又开了 nosniff）。

功能不变，只改布局和样式（2026-12-03 你提出：功能没问题，但 layout 太粗糙）。接口只新增 `/api/status` 的 `files`（见实现说明），其余不改。继续用 Pico.css，不加 UI 组件库；页面特有的样式写在组件里，共用的颜色和间距写成 CSS 变量，深色和浅色跟随系统。界面仍是英文。

现在的问题（截图看到的）：状态栏把配置文件的加载状态原样列出来，Ollama 重复一行，Refresh 单独占一行；导航看不出当前页面；拖放区文字居中而选择按钮靠左，虚线框几乎看不见；主按钮禁用时写着 "Choose statements first"，像能点；桌面上内容铺满约 1200px，行太长；结果是一串标题、列表和表格，下载按钮在最底下。

1. **整体**：内容居中，最大宽度约 760px；页头是应用名加两个分段式标签（Categorize / Update history），当前页面明显高亮。手机宽度（390px）下一列排列。
2. **状态栏**：一行小标签：Server、Ollama（on: 模型名 / not answering / off）、History（账户数、商户数）。配置文件有问题时（缺失、校验失败）对应标签变成警告色。完整的状态行放在可展开的 “Details” 里，默认收起。Refresh 是标签行末尾的小按钮。
3. **每页的结构**：一句说明 → 拖放区 → 主按钮 → 结果。页面标题不再重复导航里的名字，说明文字缩短，导出要求（all accounts、all dates、`YYYY/MM/DD`）在 Update history 页做成醒目的一行。
4. **拖放区**：更大、居中，有图标（内联 SVG）；“choose files” 是区内的按钮，隐藏浏览器自带的文件输入框；选好后显示 “3 statements chosen” 和 Clear；拖动经过时高亮。
5. **主按钮**：文字固定（Categorize / Update history），没选文件时禁用。处理中显示已用时间（例如 “Categorizing… 0:42”，开 Ollama 时提示最多约 3 分钟）。
6. **Categorize 的结果**：
   - 最上面一行数字卡片：CSV 行数、待确认、转账、文件数；下面紧接着醒目的下载按钮（带文件名）。
   - 文件：表格（第几个文件、账户、行数），出错的文件一行红色说明。
   - 警告：黄色提示框；未输出的转入单独一小段，说明原因。
   - 各来源笔数：小表格，可展开。
   - 导入 MoneyWiz 的提示：编号步骤（日期格式选 `YYYY-MM-DD`、重复用 Clear & Reconcile、搜 `[Review]`）。
7. **Update history 的结果**：成功时一行卡片（账户、商户、行数的前后变化）；每个账户一行的表格（行数、匹配、±3 天内、未匹配、跳过或错误）；失败时红色提示框写明 “Nothing changed” 和原因。
8. **逻辑**：新的显示用数据（卡片、表格行、已用时间的格式）写在 `src/lib/format.ts`，用 Vitest 测试；组件只负责展示。文件仍只按序号显示，不显示文件名。
9. **Dock 图标**（2026-12-03 决定）：开机后 Docker Desktop、容器（`unless-stopped`）和 Ollama（`brew services`）都已自动运行，“一键启动”就是把网页加到 Dock（Safari“文件 → 添加到程序坞”）。为此加上 `manifest.webmanifest`（名称 My Accountant、独立窗口、主题色）、SVG 图标和 PNG 的 `apple-touch-icon`，都放在 `public/`，同源，不用改 CSP。备选（未采用）：启动脚本先开 Docker 再 `docker compose up -d` 再打开网页，适合不想让 Docker 常驻时。

**试看方式**：用 `config/*.example.json` 的示例账户和虚构流水，另起一个 server（临时的 `CONFIG_DIR`、`DATA_DIR`，不碰真实数据），在无头浏览器里截图：桌面和手机宽度、深色和浅色，空页面、处理中、成功、部分失败、警告各一张。截图放 `agent-context/`。

**验收标准**

- 截图里上述问题都解决了；你在浏览器里用真实流水和账本各走一遍，觉得清楚、好用。
- Vitest、svelte-check、prettier、构建通过；`docker compose up -d --build` 后正常。
- 功能不变；接口只新增 `/api/status.files`，原有字段不变（server 测试只为这个字段改动）。

## Backlog

- 待确认交易的确认结果写回 `history.json`，下次直接命中。
- 网页客户端第二批：余额核对（ASB、Kiwibank 流水自带余额，对不上时推测原因，例如没记的利息，并能只导出这些交易；ANZ 手动填余额），在页面上编辑类别说明、账户 notes 和识别文字（写入前由你确认），账本里出现 `accounts.json` 没有的账户时提示并建议识别文字。
- 上传记录：每个账户最近上传覆盖到哪天，提醒久未上传或有缺口的账户。
- labeller 用 `accounts.json` 的 `bank` 和 `moneyWizName` 定位账户，不再依赖“账户名以银行名开头、目录名等于 slug”的约定（阶段 5 只做检查和警告）。
- 合并多家银行数据训练一个模型。
- 比较其他本地模型（2026-11-24）：阶段 4 先用已有的 `qwen3.6:35b`。以后在商户分组评估集上比较 Gemma 4 26B、Qwen 3.6 27B dense（GGUF 版本支持 JSON schema）等，按准确率选，再看速度以及能否与简报 agent 共用同一个模型（64 GB 内存同时加载两个模型会比较紧）。模型由 `OLLAMA_MODEL` 决定，换模型不用改代码。
- 工具链迁移：先引入 ESLint 及模块边界规则，再考虑 ESM、pnpm。
- 没见过的商户先上网查（2026-12-03 你提出）：阶段 3 验收时没见过的健身房、服装店被 ONNX 判成 Dining，因为分类器只看到 payee 字符串。做法：只查交给第 3 层的商户，清理掉卡号、分店号和前缀后用商户名搜索，把结果的标题和摘要作为不可信的参考放进 Ollama 的提示（ONNX 不变），结果缓存在 `data/`，每个商户只查一次；超时或没配置就跳过。隐私：只发商户名（不发金额、日期、账号、账户名），像人名或转账的 payee 不查，默认关闭、配置了搜索服务的密钥才开启，页头显示是否开启。搜索服务待调研（Google Custom Search 可能已不对新用户开放；Brave Search API、Ollama 的网页搜索 API、本地 SearXNG 等，比较价格、额度和隐私）。用商户分组的评估集比较查与不查的准确率，有提升才上线。阶段 9 之后单独规划。
- `@types/node` 是 22.x，运行时是 Node 24（阶段 8 审查发现，2026-12-03）：升级到 24.x，跑类型检查。

## 待你决定 / 确认

1. ~~ANZ 和 Kiwibank 导出的原始文件名或内容里有没有账号？~~ 已解决（2026-11-12）：ANZ 在文件名，Kiwibank 在文件名和内容，见设计决定 15。
2. ~~MoneyWiz 能否一次导出所有账户？~~ 已解决（2026-11-12）：能。一份导出含所有账户，`Account` 列区分；开头 `sep=,`，随后是每个账户一行的汇总行（`Name`、`Current balance`），再是交易行；转账两边各有一行（`Transfers` 互指、同日期、金额相反）。
3. ~~待确认交易的表示方式（设计决定 11）是否合适？~~ 已解决（2026-11-14）：建议写入 `Description`，不新增未知列。
4. ~~测试集比例 25%、历史查表阈值初值 0.8、Ollama 超时 30 秒 / 总截止 3 分钟、阶段 4 的决策规则、转账配对日期窗口 3 天是否可以？（阈值都会由评估再调整）~~ 已确认（2026-11-14）：按默认值，之后由评估调整。
5. ~~工具链沿用仓库现状、迁移放入 Backlog（见“工具链”），是否同意？~~ 已确认（2026-11-14）：同意。
6. ~~哪些账户是公司的、哪些是个人的？判断“公司开销还是个人消费”有没有大致规则？~~ 已解决（2026-11-19）：ASB 的账户都是公司的：主账户 `ASB Functor Limited` 和子账户 `ASB Budget`、`ASB Pool`、`ASB GST`；其余银行的账户是个人的；没有可以写成规则的判断方法。因此阶段 2a 主要靠按账户的历史查表和待确认，`notes` 只写账户性质（由我起草），以后你想到规则再补。
7. ~~随时处理记账时如何避免重复导入？~~ 已解决（2026-11-16）：同一账户的重叠上传交给 MoneyWiz 的重复检测（设计决定 18）；转账只输出转出一边（设计决定 16）；`raw/` 中的重叠文件按天合并（设计决定 2）。
