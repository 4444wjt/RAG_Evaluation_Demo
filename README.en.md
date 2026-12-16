# On-device citation and version verification

**[Inspect an answer](https://wjt-dev.github.io/RAG_Evaluation_Demo/#/lab/demo/trace)** · [Compare two runs](https://wjt-dev.github.io/RAG_Evaluation_Demo/#/lab/demo/fix) · [Review a policy draft](https://wjt-dev.github.io/RAG_Evaluation_Demo/#/lab/demo/editorial) · [简体中文](README.md)

This project helps you run regression tests on a retrieval-augmented generation (RAG) system. Pick a question to see the passages the model received and the evidence for each claim. After a code or prompt change, rerun the same questions to see which answers changed.

## A question the model could have answered

> **Question**　Do depositors have to pay a premium to the administrator every six months to get deposit insurance?
>
> **Answer**　I can't answer this question based on the provided document.

The retrieval log showed that the model had received Article 10 of China's deposit insurance regulations. The passage named the insured institution as the payer. The question substituted the depositor. The prompt told the model to abstain when information was missing, but gave no guidance on false premises. We added one instruction to the [prompt](backend/services/answering.py), translated here from Chinese.

> If the question contains a statement or premise that conflicts with the reference material, point out the discrepancy and correct it using the material instead of declining to answer.

On the next run, the model identified the payer and cited Articles 3 and 10. It still declined another question that substituted “seven calendar days” for “seven working days.” Look for F03 and F04 in the [side-by-side review](https://wjt-dev.github.io/RAG_Evaluation_Demo/#/lab/demo/fix).

### What changed on the rerun

Both runs used the same 25 questions and retrieved passages. The release gate requires mean faithfulness and mean context precision to each reach **0.80** on the 20 answerable questions. The other five questions test abstention separately.

| Metric | [First run](docs/competition/evidence/20261005T144504Z-full-39511424/README.md) | [Rerun](docs/competition/evidence/20261014T073859Z-full-1c6f091f/README.md) |
| --- | --- | --- |
| Mean faithfulness | 0.7375 | 0.8607 |
| Mean context precision | 0.9833 | 0.9833 |
| Correct abstentions | 5/5 | 5/5 |
| Release gate | Blocked | Passed |

Other code changed between runs. To isolate the effect of that one instruction, we ran a [paired test on 24 unseen questions](docs/competition/heldout-fix/20261014-deepseek/README.md). Each pair used identical retrieved passages. Of the 14 questions with false premises, 9 passed before the change and 14 passed after it. A separate check found evidence for every claim in 13 of those 14 answers.

## Try the demo

These pages show saved runs. Viewing them requires no login or API key. The interface and example documents are in Chinese.

- [Check a claim](https://wjt-dev.github.io/RAG_Evaluation_Demo/#/lab/demo/trace). In question 01, find the passage that supports the fictional company's RMB 500 million funding round.
- [Compare models](https://wjt-dev.github.io/RAG_Evaluation_Demo/#/lab/demo/comparison). Compare scores and elapsed time for three models on a separate set of six questions.
- [Audit the gate](https://wjt-dev.github.io/RAG_Evaluation_Demo/#/lab/demo/audit). See why the first 25-question run was blocked and which judgments changed with a different evaluator.
- [Review a policy draft](https://wjt-dev.github.io/RAG_Evaluation_Demo/#/lab/demo/editorial). Check a registration requirement against the editions of the Charity Law relevant to a 2018 retrospective and a 2024 article. Record what to revise or keep and export the decisions as JSON.

## Test code

The backend uses Python and FastAPI. The frontend uses React and TypeScript.

- **[Concurrency and recovery](tests/test_api.py)**. Coordinate requests with `Event`. Check that the second request returns `409` while the first is running or being serialized. Inject three kinds of failures and verify that `500` responses hide internal details and a retry returns `200`.
- **[pytest reporting](tests/conftest.py)**. Count each case once across setup, execution and teardown. Report setup and teardown errors separately. [Plugin tests](tests/test_ci_coverage_reporting.py)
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

[CI](https://github.com/wjt-dev/RAG_Evaluation_Demo/actions/workflows/ci.yml) · [Architecture](docs/architecture/README.md) · [Documentation](docs/README.md) · [Contributing](CONTRIBUTING.md) · [Apache 2.0 license](LICENSE)
