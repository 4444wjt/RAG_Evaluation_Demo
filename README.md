# 端侧引用版本核验系统

**[逐句核验演示](https://wjt-dev.github.io/RAG_Evaluation_Demo/#/lab/demo/trace)** · [查看两次评测](https://wjt-dev.github.io/RAG_Evaluation_Demo/#/lab/demo/fix) · [政策稿复核](https://wjt-dev.github.io/RAG_Evaluation_Demo/#/lab/demo/editorial) · [English](README.en.md)

这套工具用于 RAG 问答系统的回归测试。选一道题，就能看到模型拿到了哪些资料、回答里的每句话有什么依据。改完代码或提示词，可以用同一批题重跑，逐题看哪些回答变了。

## 一次错误拒答

> **问题**　为获得存款保险保障，存款人必须每 6 个月向管理机构缴纳一次保费，对吗？
>
> **模型回答**　根据提供的文档，无法回答该问题。

检索记录里已经有了《存款保险条例》第十条。原文写的是「投保机构」，题目却把缴费人换成了「存款人」。

原来的提示词只说了在资料不足时拒答，没说遇到错误前提该怎么办。修改时在[问答提示词](backend/services/answering.py)里补了一句。

> 如果问题中的说法或前提与参考资料不一致，请依据参考资料指出并纠正，不要拒答。

复测时，模型答出了「投保机构」，并引用了第三条和第十条。下一题把「7 个工作日」写成了「7 个自然日」，模型仍然拒答。[查看 F03 和 F04 的回答与原文](https://wjt-dev.github.io/RAG_Evaluation_Demo/#/lab/demo/fix)

### 复测结果

两次评测都用了相同的 25 道题和检索片段。其中 20 道有答案，回答的平均忠实度和检索的平均上下文精度都要达到 **0.80** 才能放行。另 5 道没有答案，单独检查模型是否正确拒答。

| 指标 | [首次评测](docs/competition/evidence/20261005T144504Z-full-39511424/README.md) | [同题复测](docs/competition/evidence/20261014T073859Z-full-1c6f091f/README.md) |
| --- | --- | --- |
| 平均忠实度 | 0.7375 | 0.8607 |
| 平均上下文精度 | 0.9833 | 0.9833 |
| 正确拒答 | 5/5 | 5/5 |
| 质量门禁 | 拦截 | 放行 |

两次运行之间还改过其他代码。为了单独看这句提示词的效果，又选了 [24 道没参与调试的新题](docs/competition/heldout-fix/20261014-deepseek/README.md)，固定检索内容，只改这一句。14 道含错误前提的题里，原来通过 9 道，改后通过 14 道。再逐句查证，其中 13 道的回答每一句都有原文支持。

## 在线试用

下面的示例读取已保存的结果，免登录，也不用填 API Key。

- [逐句核验](https://wjt-dev.github.io/RAG_Evaluation_Demo/#/lab/demo/trace)　打开「问题 01」，在「逐句判定」里看虚构企业的融资金额「5 亿元」出自哪句话。
- [多模型对比](https://wjt-dev.github.io/RAG_Evaluation_Demo/#/lab/demo/comparison)　比较 3 个模型在同一组 6 道题上的得分和耗时。
- [门禁审计](https://wjt-dev.github.io/RAG_Evaluation_Demo/#/lab/demo/audit)　查看首次评测未通过的原因，再对比换一个模型评分后哪些题的判定变了。
- [政策稿复核](https://wjt-dev.github.io/RAG_Evaluation_Demo/#/lab/demo/editorial)　对照两版《慈善法》，判断一篇回顾 2018 年的稿件和一篇 2024 年的解读稿能否都写「依法登记满二年」。复核意见和来源版本可以一起导出为 JSON。

## 测试代码

后端用 Python 和 FastAPI，前端用 React 和 TypeScript。

- **[接口并发与恢复](tests/test_api.py)**　用 `Event` 控制两个请求的先后顺序。第一个请求还在执行或序列化时，第二个请求应返回 `409`。分别模拟评测、序列化、响应校验失败，检查 `500` 响应是否泄露内部信息、重试能否返回 `200`。
- **[pytest 结果统计](tests/conftest.py)**　同一条用例会分别生成准备、执行和清理报告。插件按用例计数，单独记录准备和清理阶段的错误。[统计用例](tests/test_ci_coverage_reporting.py)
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

[持续集成](https://github.com/wjt-dev/RAG_Evaluation_Demo/actions/workflows/ci.yml) · [架构](docs/architecture/README.md) · [文档索引](docs/README.md) · [贡献指南](CONTRIBUTING.md) · [Apache 2.0 许可](LICENSE)
