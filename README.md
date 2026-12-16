# RAG 问答质量评测平台

**目录**　[测试范围](#测试范围) · [回归案例](#回归案例) · [测试代码](#测试代码) · [快速启动](#快速启动) · [English](README.en.md)

给法规问答服务做回归测试。逐题对照问题、模型回答和检索原文，检查模型有没有答错、该不该拒答、引用能不能支持结论。接口测试用 Python、pytest 和 FastAPI TestClient，回答质量用 Ragas 评测。

**[在线演示](https://wjt-dev.github.io/RAG_Evaluation_Demo/#/lab/demo/trace)**　[25 题回归报告](docs/competition/evidence/20261014T073859Z-full-1c6f091f/README.md) · [24 道新题对照](docs/competition/heldout-fix/20261014-deepseek/README.md) · [CI 运行记录](https://github.com/wjt-dev/RAG_Evaluation_Demo/actions/workflows/ci.yml)

## 测试范围

| 测试场景 | 检查内容 |
| --- | --- |
| [逐句核验](https://wjt-dev.github.io/RAG_Evaluation_Demo/#/lab/demo/trace) | 模型引用的文字能否在检索结果中找到，原文能否支持这句话 |
| [多模型对比](https://wjt-dev.github.io/RAG_Evaluation_Demo/#/lab/demo/comparison) | 在同一组 6 道题上，比较 3 个模型的回答、各项得分和耗时 |
| [门禁审计](https://wjt-dev.github.io/RAG_Evaluation_Demo/#/lab/demo/audit) | 哪项指标导致拦截，换一个模型评分后哪些题的判定发生了变化 |
| [政策稿复核](https://wjt-dev.github.io/RAG_Evaluation_Demo/#/lab/demo/editorial) | 根据稿件日期对照两版《慈善法》，逐条记录修改意见，导出含来源版本的 JSON |

在线演示使用已保存的评测结果，无需登录或填写 API Key。第一次看可以打开「问题 01」，往下找到「逐句判定」，核对示例中「5 亿元」这笔融资的原文出处。

## 回归案例

### 检索到了原文，模型仍然拒答

> **问题**　为获得存款保险保障，存款人必须每 6 个月向管理机构缴纳一次保费，对吗？
>
> **模型回答**　根据提供的文档，无法回答该问题。

在检索记录里能找到《存款保险条例》第十条。原文写的是「投保机构」，题目却把缴费人换成了「存款人」。

原来的提示词要求模型在资料不足时拒答，却没说遇到错误前提该怎么办。修改后的[问答逻辑](backend/services/answering.py)多了一条指令。

> 如果问题中的说法或前提与参考资料不一致，请依据参考资料指出并纠正，不要拒答。

复测时，模型指出应由投保机构缴费，并引用了第三条和第十条。原先误拒答的 4 道题里，3 道得到了纠正。剩下的 F04 把「7 个工作日」写成了「7 个自然日」，模型检索到了原文，仍然拒答。[对照 F03 和 F04 的回答与原文](https://wjt-dev.github.io/RAG_Evaluation_Demo/#/lab/demo/fix)

### 复测结果

两次评测使用同一组 25 道题，每道题检索到的片段也相同。其中 20 道有答案，回答的平均忠实度和检索的平均上下文精度都要达到 **0.80** 才能放行。另 5 道没有答案，单独检查模型是否正确拒答。

| 指标 | [首次评测](docs/competition/evidence/20261005T144504Z-full-39511424/README.md) | [同题复测](docs/competition/evidence/20261014T073859Z-full-1c6f091f/README.md) |
| --- | --- | --- |
| 平均忠实度 | 0.7375 | 0.8607 |
| 平均上下文精度 | 0.9833 | 0.9833 |
| 正确拒答 | 5/5 | 5/5 |
| 质量门禁 | 拦截 | 放行 |

两次运行之间还改过其他代码。为了单独看这句提示词的效果，又选了 [24 道没参与调试的新题](docs/competition/heldout-fix/20261014-deepseek/README.md)，固定检索内容，只改这一句。14 道含错误前提的题，改前通过 9 道，改后通过 14 道。5 道资料不足的题，模型仍全部拒答。逐句检查后，14 道纠错回答中有 13 道的每句话都能找到依据。

### 换一个模型评分，结果还一样吗？

同一版本重跑 25 题，DeepSeek 自评的平均忠实度为 **0.8607**，由 Qwen2.5-72B 评分的另一轮为 **0.7992**。按 0.80 的阈值，前一轮放行，后一轮拦截。

比对原始记录发现，两轮有 7 道题的回答发生了变化。只看回答逐字相同的 13 道有答案题，两个评分模型给出的均分分别为 **0.9377** 和 **0.8718**。[查看逐题评分差异](docs/competition/evidence/20261014T125415Z-full-a5002d4f/README.md)

## 测试代码

后端接口用 pytest 和 FastAPI TestClient 测试。前端用 React 和 TypeScript 开发，组件测试用 Vitest，浏览器测试用 Playwright。

- **[接口并发与恢复](tests/test_api.py)**　用线程池和 `Event` 控制 `/evaluate` 的请求时序。在执行和序列化阶段分别重复提交，检查第二次请求返回 `409`，引擎只执行一次。分别模拟评测、序列化和响应校验失败，检查 `500` 响应不泄露内部信息，锁释放后重试返回 `200`。
- **[pytest 报告插件](tests/conftest.py)**　把准备、执行和清理阶段的报告按用例 ID 汇总，单独记录准备和清理阶段的错误，自动写入 [GitHub Actions](.github/workflows/ci.yml) 的运行摘要。[插件回归用例](tests/test_ci_coverage_reporting.py)
- **[浏览器文件导入](frontend/browser-tests/workspace-inputs.spec.ts)**　用 Playwright 在两种窗口尺寸下切换示例和本地文件，拦截上传请求，逐字节核对文档和题集。
- **[逐句核验](backend/services/trace.py)**　检查引文能否在检索片段中找到，另存模型对这句话的判断。[解析与引文测试](tests/test_trace_service.py)
- **[质量门禁](backend/core/gate.py)**　用正式评测的判定函数回放两份记录，检查放行和拦截时的退出码与 JUnit 报告。[回放测试](tests/test_gate_replay.py)

## 快速启动

<details>
<summary><strong>离线复算上面两次评测的结果</strong></summary>

以下命令适用于 Windows PowerShell 和 Python 3.11。首次安装依赖需要联网，回放阶段直接读取仓库内的记录。

```powershell
git clone https://github.com/wjt-dev/RAG_Evaluation_Demo.git
Set-Location RAG_Evaluation_Demo
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -c requirements.txt numpy pandas

$evidence = "docs/competition/evidence"
$before = "$evidence/20261005T144504Z-full-39511424/api-response.json"
$after = "$evidence/20261014T073859Z-full-1c6f091f/api-response.json"
.\.venv\Scripts\python.exe scripts/gate_replay.py $after --baseline $before
```

预期看到复测记录 `PASS`，随后是与首次运行的逐题比较。单独回放首次运行会返回退出码 `1`，表示门禁成功拦截了未达标的结果。[接入 CI 并导出 JUnit XML](docs/gate-replay.md)

</details>

<details>
<summary><strong>用自己的资料运行评测</strong></summary>

先完成上面的克隆和虚拟环境创建，再在仓库根目录安装完整依赖。以下命令会保留已有的 `.env` 配置。

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

按照 `.env.example` 填写 `.env` 中所选模型的凭据，将 `BAAI/bge-small-zh-v1.5` 放到 `models/bge-small-zh-v1.5/`。然后启动后端。

```powershell
.\.venv\Scripts\python.exe -m uvicorn backend.api.app:create_app --factory --host 127.0.0.1 --port 8000 --workers 1
```

在另一个终端进入仓库的 `frontend` 目录，使用 Node.js 24 依次运行 `npm ci` 和 `npm run dev`。打开 `http://127.0.0.1:5173/#/lab/workspace`，导入资料和题集，选择模型并开始评测。模型服务可能按调用量收费。[模型接入与部署](docs/DEPLOYMENT.md)

</details>

<details>
<summary><strong>运行接口、pytest 插件和门禁的定向测试</strong></summary>

在仓库根目录使用上面创建的虚拟环境，无需配置模型密钥。

```powershell
.\.venv\Scripts\python.exe -m pip install -r tests/requirements.txt
.\.venv\Scripts\python.exe -m pytest -q `
  tests/test_ci_coverage_reporting.py tests/test_gate_replay.py `
  tests/test_api.py::test_post_evaluate_busy_returns_409_until_execution_and_serialization_finish `
  tests/test_api.py::test_post_evaluate_runtime_failure_is_safe_and_releases_lock
```

</details>

[架构](docs/architecture/README.md) · [文档索引](docs/README.md) · [贡献指南](CONTRIBUTING.md) · [Apache 2.0 许可](LICENSE)
