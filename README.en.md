# RAG Answer Quality Evaluation Platform

**Contents** · [Test coverage](#test-coverage) · [Regression example](#regression-example) · [Test code](#test-code) · [Quick start](#quick-start) · [简体中文](README.md)

This project tests a retrieval-augmented question answering service for legal texts. Each case pairs the question and answer with the retrieved passages so you can check unsupported claims, incorrect refusals and scoring differences. The API tests use Python, pytest and FastAPI TestClient. Ragas scores the answers.

**[Static demo](https://wjt-dev.github.io/RAG_Evaluation_Demo/#/lab/demo/trace)** · [25-question regression report](docs/competition/evidence/20261014T073859Z-full-1c6f091f/README.md) · [24 held-out questions](docs/competition/heldout-fix/20261014-deepseek/README.md) · [CI runs](https://github.com/wjt-dev/RAG_Evaluation_Demo/actions/workflows/ci.yml)

## Test coverage

| Scenario | What to check |
| --- | --- |
| [Citation review](https://wjt-dev.github.io/RAG_Evaluation_Demo/#/lab/demo/trace) | Does the quoted passage appear in the retrieved text, and does it support the claim? |
| [Model comparison](https://wjt-dev.github.io/RAG_Evaluation_Demo/#/lab/demo/comparison) | How do three models compare on answers, scores and elapsed time across the same six questions? |
| [Release audit](https://wjt-dev.github.io/RAG_Evaluation_Demo/#/lab/demo/audit) | Which metric blocked the run? Which judgments changed when a different model scored the answers? |
| [Policy review](https://wjt-dev.github.io/RAG_Evaluation_Demo/#/lab/demo/editorial) | Compare each draft's date with two editions of the Charity Law. Record edits and export decisions with source versions as JSON. |

The demo displays saved results without a login or API key. The interface and examples are in Chinese. Start with question 01 and scroll to 逐句判定 to find the source of the fictional company's RMB 500 million funding figure.

## Regression example

### The model declined to answer even though it had the passage

> **Question**　Do depositors have to pay a premium to the administrator every six months to get deposit insurance?
>
> **Answer**　I can't answer this question based on the provided document.

The retrieval log showed that the model had received Article 10 of China's deposit insurance regulations. The passage named the insured institution as the payer. The question substituted the depositor. The prompt told the model to abstain when information was missing, but gave no guidance on false premises. We added one instruction to the [prompt](backend/services/answering.py), translated here from Chinese.

> If the question contains a statement or premise that conflicts with the reference material, point out the discrepancy and correct it using the material instead of declining to answer.

On the next run, the model identified the payer and cited Articles 3 and 10. It corrected three of the four false premises it had previously declined to address. It still declined F04, which substituted “seven calendar days” for “seven working days.” [Compare the answers and passages for F03 and F04](https://wjt-dev.github.io/RAG_Evaluation_Demo/#/lab/demo/fix).

### What changed on the rerun

Both runs used the same 25 questions and retrieved passages. The release gate requires mean faithfulness and mean context precision to each reach **0.80** on the 20 answerable questions. The other five questions test abstention separately.

| Metric | [First run](docs/competition/evidence/20261005T144504Z-full-39511424/README.md) | [Rerun](docs/competition/evidence/20261014T073859Z-full-1c6f091f/README.md) |
| --- | --- | --- |
| Mean faithfulness | 0.7375 | 0.8607 |
| Mean context precision | 0.9833 | 0.9833 |
| Correct abstentions | 5/5 | 5/5 |
| Release gate | Blocked | Passed |

Other code changed between runs. To isolate the effect of that one instruction, we ran a [paired test on 24 unseen questions](docs/competition/heldout-fix/20261014-deepseek/README.md). Each pair used identical retrieved passages. Of the 14 questions with false premises, 9 passed before the change and 14 passed after it. The model still abstained on all five unanswerable questions. A separate check found evidence for every claim in 13 of the 14 corrected answers.

### How much does the choice of judge matter?

We ran the same version twice on 25 questions. Mean faithfulness was **0.8607** when DeepSeek scored its own answers and **0.7992** when Qwen2.5-72B scored a second run. The first run cleared the 0.80 threshold and the second fell short.

Seven answers changed between runs. To compare judges on identical text, we isolated the 13 answerable questions with exactly the same answers. DeepSeek gave them a mean score of **0.9377** and Qwen **0.8718**. [See the individual scores](docs/competition/evidence/20261014T125415Z-full-a5002d4f/README.md).

## Test code

The backend tests use pytest and FastAPI TestClient. The React and TypeScript frontend uses Vitest for components and Playwright for browser tests.

- **[Concurrency and recovery](tests/test_api.py)**. Use a thread pool and `Event` to submit a second `/evaluate` request during execution and serialization. Assert that the second request returns `409` and the engine runs only once. Simulate failures in execution, serialization and response validation. Verify that `500` responses hide internal details and a retry returns `200` after the lock is released.
- **[pytest reporting plugin](tests/conftest.py)**. Group setup, call and teardown reports by test ID, flag setup and teardown errors separately and write the summary to [GitHub Actions](.github/workflows/ci.yml). [Plugin tests](tests/test_ci_coverage_reporting.py)
- **[File imports](frontend/browser-tests/workspace-inputs.spec.ts)**. Use Playwright to switch between sample and local files at two viewport sizes. Intercept uploads and compare the document and test set byte for byte.
- **[Trace verification](backend/services/trace.py)**. Locate quotes in the retrieved passages and record the model's judgment separately. [Trace tests](tests/test_trace_service.py)
- **[Release gate](backend/core/gate.py)**. Replay both records with the same function used in evaluation. Verify exit codes and JUnit reports. [Replay tests](tests/test_gate_replay.py)

## Quick start

<details>
<summary><strong>Replay the two runs offline</strong></summary>

Use Python 3.11 and PowerShell on Windows. The initial installation needs network access. Replay reads the records included in this repository.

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

Expect `PASS` for the rerun, followed by a comparison with the first run. Replaying the first run alone returns exit code `1` because its score falls below the threshold. [Run the gate in CI and export JUnit XML](docs/gate-replay.md).

</details>

<details>
<summary><strong>Evaluate your own documents</strong></summary>

After cloning the repository and creating the virtual environment above, install the full dependencies from the repository root. The command preserves an existing `.env` file.

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

Configure the chosen provider in `.env` using `.env.example` as a guide. Place `BAAI/bge-small-zh-v1.5` in `models/bge-small-zh-v1.5/`. Then start the backend.

```powershell
.\.venv\Scripts\python.exe -m uvicorn backend.api.app:create_app --factory --host 127.0.0.1 --port 8000 --workers 1
```

In another terminal, enter the `frontend` directory. With Node.js 24, run `npm ci` followed by `npm run dev`. Open `http://127.0.0.1:5173/#/lab/workspace`, import your documents and test set, and choose a model. Your provider may charge for model calls. [Model configuration and deployment](docs/DEPLOYMENT.md).

</details>

<details>
<summary><strong>Run the focused API, pytest plugin and release gate tests</strong></summary>

Use the virtual environment above from the repository root. No model keys are required.

```powershell
.\.venv\Scripts\python.exe -m pip install -r tests/requirements.txt
.\.venv\Scripts\python.exe -m pytest -q `
  tests/test_ci_coverage_reporting.py tests/test_gate_replay.py `
  tests/test_api.py::test_post_evaluate_busy_returns_409_until_execution_and_serialization_finish `
  tests/test_api.py::test_post_evaluate_runtime_failure_is_safe_and_releases_lock
```

</details>

[Architecture](docs/architecture/README.md) · [Documentation](docs/README.md) · [Contributing](CONTRIBUTING.md) · [Apache 2.0 license](LICENSE)
