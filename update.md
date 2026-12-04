# GlucoSense XAI — Capstone Update & Architecture Flow Guide (`update.md`)

> Is document mein woh sab kuch detail mein aur step-by-step flow ke saath likha gaya hai jo aaj humne project mein update aur fix kiya — taaki aap easily samajh sakein aur Sir ko confidently live demo + explanation de sakein.

---

## 1. Quick Summary: Aaj Humne Kya-Kya Update Kiya?

Pehle yeh system ek **single-model static predictor** tha (sirf `XGBoost` se ek prediction deta tha, history sirf table dikhati thi, aur What-If ya bulk screening nahi thi). Aaj humne isko ek **complete interactive Explainable AI (XAI) clinical decision-support prototype** mein upgrade kiya hai:

| # | Naya Feature / Fix | Kya Fayda Hua? |
|---|---|---|
| 1 | **5-Model Live Ensemble Consensus & Model Switcher** | Ek hi patient par 5 ML models (`XGBoost`, `RandomForest`, `LogisticRegression`, `SVM`, `KNN`) ka live agreement dikhta hai aur kisi bhi model ka SHAP graph switch karke dekh sakte hain. |
| 2 | **Interactive "What-If" Risk Simulator** | Patient/doctor sliders (`Glucose`, `BMI`, `BP`, `Insulin`, `Age`) move karke live dekh sakta hai ki lifestyle/vitals sudharne se risk % kitna ghatta hai (bina DB mein duplicate record save kiye). |
| 3 | **History Analytics + Saved SHAP Report + CSV/PDF Export** | Purane records par **Report** click karke full SHAP report dobara khul jata hai, top par analytics cards + risk distribution chart dikhta hai, aur CSV + PDF Print export milta hai. |
| 4 | **Batch CSV Patient Screening (`/batch`)** | Ek CSV file upload karke ek saath up to 500 patients ka risk score + top SHAP drivers nikal sakte hain aur results CSV download kar sakte hain. |
| 5 | **Model Benchmarks & Global Feature Importance** | `10-Fold CV ROC-AUC`, tuned hyperparameters (`best_params`), Global Feature Importance (`XGBoost` vs `RandomForest`), aur Custom Pipeline status UI par aa gaya. |
| 6 | **Bug Fixes (`MODEL_DIR` + macOS Port `5000` 403 Fix)** | Relative `MODEL_DIR` bug fix kiya aur macOS AirPlay (`AirTunes` 403 Forbidden) conflict solve karne ke liye local backend port `5001` par shift kiya. |

---

## 2. End-to-End System Flow (Request Kaise Travel Karti Hai)

```mermaid
flowchart TD
    U["User Browser (React + Vite :3000)"] -->|"/api/* proxy"| V["Vite Dev Proxy -> http://127.0.0.1:5001"]
    V --> F["Flask REST API (backend/app.py)"]

    F --> P1["POST /api/predict\n(Single + Consensus + What-If)"]
    F --> P2["POST /api/predict/batch\n(CSV Bulk Screening)"]
    F --> H1["GET /api/history, /stats, /export, /:id"]
    F --> M1["GET /api/models & /feature-importance"]

    P1 --> ML["ml/predict.py\n(validate -> impute/scale -> 5 Models -> SHAP)"]
    P2 --> ML
    M1 --> ML

    P1 -->|"save=true"| DB[("MySQL: diabetes_db\n(prediction_history)")]
    P1 -.->|"save=false (What-If / Model Switch)"| SKIP["Skip DB Insert"]
    H1 --> DB
```

### Flow Samajhne Ka Simple Tarika:
1. User React UI (`http://localhost:3000`) par action karta hai (form submit, slider move, CSV upload, ya history/models page open).
2. Vite dev server (`frontend/vite.config.js`) har `/api/...` call ko backend `http://127.0.0.1:5001` par forward karta hai.
3. Flask routes request validate karke `backend/ml/predict.py` ko call karte hain.
4. `ml/predict.py` ek baar load kiye hue cached models (`_cache`) aur `preprocessor.pkl` se milliseconds mein inference + SHAP computation karta hai.
5. Agar normal prediction hai (`save: true`), toh record MySQL `diabetes_db` mein save hota hai; agar **What-If Simulation** ya **Model Switch** hai (`save: false`), toh DB touch nahi hota.

---

## 3. Feature-by-Feature Detailed Explanation (Kya & Kaise Kiya)

### Update 1: 5-Model Live Ensemble Consensus & Model Switcher

**Pehle kya gap tha:**
`backend/saved_models/` mein sabhi 5 models (`XGBoost`, `RandomForest`, `LogisticRegression`, `SVM`, `KNN`) aur unke 5 SHAP explainers saved the, lekin `backend/ml/predict.py` mein `PRIMARY_MODEL = "XGBoost"` hardcoded tha — baaki 4 models live prediction mein use hi nahi ho rahe the.

**Humne kaise update kiya:**
1. **Backend ([backend/ml/predict.py](backend/ml/predict.py)):**
   - `AVAILABLE_MODELS = ["XGBoost", "RandomForest", "LogisticRegression", "SVM", "KNN"]` list banayi aur per-model lazy caching (`_load_model()`, `_load_explainer()`, `_load_preprocessor()`) add ki.
   - `_compute_consensus(input_scaled)` function banaya jo ek hi preprocessed input par sabhi 5 trained classifiers se `predict_proba` run karke:
     - `model_consensus` list (har model ka probability %, risk tier, aur prediction)
     - `consensus_summary` (e.g., `"5/5 models predict elevated risk"` aur average probability) return karta hai.
   - `predict(raw_input, model_name=..., include_consensus=True)` ko update kiya taaki user koi bhi model select karke uska SHAP explanation le sake. (Saath hi `top_factors` ko fix kiya taaki woh column order ke bajay **strongest positive SHAP values** ke order mein top 3 drivers de.)
2. **Backend Route ([backend/routes/predict_routes.py](backend/routes/predict_routes.py)):**
   - `POST /api/predict` ab optional `"model"` accept karta hai aur invalid model name par `422` error deta hai.
3. **Frontend ([InputForm.jsx](frontend/src/components/InputForm.jsx), [ModelConsensus.jsx](frontend/src/components/ModelConsensus.jsx), [ResultPage.jsx](frontend/src/pages/ResultPage.jsx)):**
   - Form par **Primary Explainer Model** dropdown add kiya.
   - Result page par naya `ModelConsensus` component add kiya jo 5 models ki horizontal probability bars + agreement count dikhata hai.
   - Kisi bhi model row par click karne par `handleSelectModel(modelName)` call hota hai (`save: false` ke saath), aur poora Risk Gauge + SHAP chart us selected model ke hisaab se live update ho jata hai!

---

### Update 2: Interactive "What-If" Counterfactual Risk Simulator

**Pehle kya gap tha:**
User ko pata chalta tha ki `Glucose` aur `BMI` ki wajah se risk high hai, lekin yeh nahi dikhta tha ki *kitna kam karne se* risk safe zone mein aayega.

**Humne kaise update kiya:**
1. **Backend (`save: false` flag in [backend/routes/predict_routes.py](backend/routes/predict_routes.py)):**
   - `POST /api/predict` mein `"save"` boolean parameter add kiya (default `true`).
   - Jab `save: false` bheja jata hai, toh prediction + SHAP + consensus compute hota hai, lekin `PredictionHistory` table mein koi row insert nahi hoti (history table clean rehti hai).
2. **Frontend ([frontend/src/components/WhatIfSimulator.jsx](frontend/src/components/WhatIfSimulator.jsx) & [ResultPage.jsx](frontend/src/pages/ResultPage.jsx)):**
   - Current patient ke `inputs` se 5 modifiable sliders initialize hote hain: `Glucose`, `BMI`, `Diastolic BP`, `Serum Insulin`, `Age`.
   - Slider move karte hi 250ms debounce ke saath `predictDiabetes(simInputs, { model: activeModel, save: false })` call hota hai.
   - Top comparison banner mein real-time dikhta hai:
     - **Baseline Risk** (original %)
     - **Simulated Risk** (naya %)
     - **Risk Change (Delta)** (e.g. `-48.5%` green arrow ke saath jab risk kam ho)
   - **Reset Baseline** button se ek click mein original values wapas aa jati hain.

---

### Update 3: History Analytics, View Past SHAP Report, CSV & PDF Export

**Pehle kya gap tha:**
- Backend mein `GET /api/history/<id>` aur `api.js` mein `getHistoryRecord(id)` already tha, par UI mein kisi purane record ka SHAP chart wapas kholne ka koi button nahi tha.
- History page par koi aggregate stats ya CSV export nahi tha, aur Result page par printable medical-style summary nahi thi.

**Humne kaise update kiya:**
1. **Backend ([backend/routes/history_routes.py](backend/routes/history_routes.py)):**
   - `GET /api/history/stats`: SQLAlchemy aggregation (`func.avg`, `func.count`, `group_by`) se `total`, `distribution` (`low`, `moderate`, `high`), `avg_probability`, `avg_glucose`, `avg_bmi`, `avg_age` return karta hai.
   - `GET /api/history/export`: `csv.writer` se sabhi records ko `diabetes_prediction_history.csv` file ke roop mein download karwata hai.
   - *(Note: `db_models.py` ka MySQL table schema unchanged rakha gaya taaki aapke existing `diabetes_db` database mein koi migration error na aaye.)*
2. **Frontend ([HistoryPage.jsx](frontend/src/pages/HistoryPage.jsx), [HistoryTable.jsx](frontend/src/components/HistoryTable.jsx), [ResultPage.jsx](frontend/src/pages/ResultPage.jsx), [App.jsx](frontend/src/App.jsx), [index.css](frontend/src/index.css)):**
   - **Analytics Banner:** History page par 4 stat tiles (*Total Screenings*, *High Risk Cases*, *Avg Risk Score*, *Avg Glucose*) + Recharts horizontal **Risk Tier Distribution** bar chart add kiya.
   - **View Report (`/result/:id`):** History table ke har row mein **Report** button add kiya jo `/result/:id` route open karta hai. `ResultPage` DB se saved SHAP values + inputs load karta hai aur saath hi live 5-model consensus bhi enrich kar deta hai.
   - **Export CSV & Print/PDF:** History page par **Export CSV** button aur Result page par **Print / PDF Report** button (`window.print()` + `@media print` CSS jo navbar/footer/sliders hide karke clean report print karta hai).

---

### Update 4: Batch Patient Screening via CSV Upload (`/batch`)

**Pehle kya gap tha:**
Ek-ek patient manually form mein bharna padta tha; hospital/clinic bulk screening ka workflow nahi tha.

**Humne kaise update kiya:**
1. **Backend ([backend/ml/predict.py](backend/ml/predict.py) & [backend/routes/predict_routes.py](backend/routes/predict_routes.py)):**
   - `normalize_input_keys(raw)` helper banaya taaki CSV mein columns chahe Pima style (`Pregnancies`, `Glucose`, `BloodPressure`, `BMI`...) hon ya camelCase (`bloodPressure`, `diabetesPedigreeFunction`...), dono seamlessly accept ho jayein.
   - `predict_batch(rows, model_name)` har row ko `validate_input()` se check karta hai, valid rows par probability + risk tier + top 2 SHAP drivers compute karta hai, aur invalid rows ko skip karke error count report karta hai.
   - `POST /api/predict/batch` endpoint add kiya (`multipart/form-data` CSV upload ya JSON `{rows: [...]}` support, max 500 rows per batch).
2. **Frontend ([frontend/src/pages/BatchPage.jsx](frontend/src/pages/BatchPage.jsx), [Navbar.jsx](frontend/src/components/Navbar.jsx), [App.jsx](frontend/src/App.jsx)):**
   - Navbar mein **Batch CSV** tab add kiya (`/batch`).
   - Demo ke liye **Download Sample CSV** button diya hai (6 realistic patients ke saath — taaki Sir ke saamne 1 click mein sample download karke upload dikha sakein).
   - Upload ke baad summary tiles + full table + **Export Results CSV** button milta hai.

---

### Update 5: Model Benchmarks & Global Feature Importance Upgrade

**Pehle kya gap tha:**
`backend/saved_models/metrics_report.json` mein `cv_roc_auc` aur tuned `best_params` already stored the, par UI par display nahi ho rahe the; aur Global Feature Importance ya Custom Model (`ml/train_custom.py`) ka status UI par nahi dikhta tha.

**Humne kaise update kiya:**
1. **Backend ([backend/ml/predict.py](backend/ml/predict.py) & [backend/routes/model_routes.py](backend/routes/model_routes.py)):**
   - `get_global_feature_importance()` add kiya jo `XGBoost_model.pkl` aur `RandomForest_model.pkl` se `feature_importances_` nikal kar normalized % mein rank karta hai.
   - `GET /api/models/feature-importance` endpoint expose kiya.
2. **Frontend ([ModelComparison.jsx](frontend/src/components/ModelComparison.jsx) & [ModelsPage.jsx](frontend/src/pages/ModelsPage.jsx)):**
   - Comparison table mein **10-Fold CV AUC** column aur **Tuned Hyperparameters** (`best_params`) column add kiya.
   - **Global Feature Importance** grouped bar chart (`XGBoost` vs `RandomForest`) add kiya.
   - **Custom Dataset Pipeline Status** card add kiya jo `/api/models/custom` check karke batata hai ki custom CSV model trained hai ya CLI command se train kiya ja sakta hai.

---

### Update 6: Do Important Bugs Jo Humne Testing Mein Pakde Aur Fix Kiye

1. **Relative `MODEL_DIR` Path Bug (`predict.py` & `model_routes.py`):**
   - `backend/.env` mein `MODEL_DIR=saved_models/` relative path likha tha. Jab server ya `pytest` repo root (`capstone/`) se chalaya jata tha, toh code `capstone/saved_models/` dhoondhne lagta tha (jabki files `capstone/backend/saved_models/` mein thin) aur `503` error deta tha.
   - **Fix:** `resolve_model_dir()` helper add kiya jo relative `MODEL_DIR` ko hamesha `backend/` ke relative resolve karta hai — ab app aur tests kisi bhi directory se chal sakte hain.

2. **macOS Port `5000` (`AirTunes` 403 Forbidden) Conflict (`app.py` & `vite.config.js`):**
   - Jab browser mein `http://localhost:3000/models` khola gaya, toh `Models not ready: Request failed with status code 403` error aaya.
   - `curl -i http://localhost:5000/api/models` check karne par dikha: `Server: AirTunes/1005.13.5` (macOS ka Apple AirPlay Receiver port `5000` hold karke `403 Forbidden` return karta hai!).
   - **Fix:** Local Flask dev server (`backend/app.py`) ka default port `5001` (`PORT` env var se configurable) kiya aur `frontend/vite.config.js` proxy target `http://127.0.0.1:5001` par update kiya. *(Docker config `docker-compose.yml` aur `nginx.conf` ko untouched rakha hai taaki containerized run bilkul same chale.)*

---

## 4. Complete List of Changed & Added Files

### Backend
- Modified: `backend/ml/predict.py` — Multi-model caching, `resolve_model_dir()`, `_compute_consensus()`, `predict_batch()`, `normalize_input_keys()`, `get_global_feature_importance()`.
- Modified: `backend/routes/predict_routes.py` — `model` selector + `save: false` support in `POST /api/predict`; new `POST /api/predict/batch`.
- Modified: `backend/routes/history_routes.py` — New `GET /api/history/stats` and `GET /api/history/export`.
- Modified: `backend/routes/model_routes.py` — New `GET /api/models/feature-importance` + `resolve_model_dir()`.
- Modified: `backend/app.py` — Local dev port changed from `5000` to `5001` (configurable via `PORT`).
- Modified: `backend/tests/test_api.py` — Added integration tests for multi-model prediction, `save: false` simulation, batch CSV upload, history stats/export, and global feature importance.

### Frontend
- Modified: `frontend/vite.config.js` — Proxy target updated to `http://127.0.0.1:5001`.
- Modified: `frontend/src/services/api.js` — Added `predictBatchCSV`, `getHistoryStats`, `getHistoryExportUrl`, `clearAllHistory`, `getGlobalFeatureImportance`, `getCustomModelInfo`, and `{ model, save }` options on `predictDiabetes`.
- Modified: `frontend/src/index.css` — Added `@media print` styling for clean PDF reports.
- Modified: `frontend/src/App.jsx` & `frontend/src/components/Navbar.jsx` — Added `/result/:id` and `/batch` (`Batch CSV`) routes/links.
- Modified: `frontend/src/components/InputForm.jsx` — Added **Primary Explainer Model** selector.
- New: `frontend/src/components/ModelConsensus.jsx` — 5-model agreement & interactive SHAP model switcher.
- New: `frontend/src/components/WhatIfSimulator.jsx` — Real-time counterfactual sliders & risk delta card.
- Modified: `frontend/src/pages/ResultPage.jsx` — Integrated `ModelConsensus`, `WhatIfSimulator`, `/result/:id` historical loading, and **Print / PDF Report**.
- Modified: `frontend/src/components/HistoryTable.jsx` & `frontend/src/pages/HistoryPage.jsx` — Added summary analytics, risk distribution chart, **Report** drill-down button, and **Export CSV**.
- New: `frontend/src/pages/BatchPage.jsx` — Bulk CSV upload, sample CSV download, summary tiles, and results CSV export.
- Modified: `frontend/src/components/ModelComparison.jsx` & `frontend/src/pages/ModelsPage.jsx` — Added `10-Fold CV AUC`, `Tuned Hyperparameters`, **Global Feature Importance** chart, and **Custom Dataset Pipeline Status**.

---

## 5. Verification Checklist (Sab Test & Check Ho Chuka Hai)

1. **Backend Automated Tests (`./backend/venv/bin/pytest backend/tests -v`):**
   - **23 / 23 tests PASSED** (preprocessing tests, custom training tests, API validation, multi-model consensus, What-If `save: false`, batch CSV upload, history stats/export, global feature importance).
2. **Frontend Production Build (`cd frontend && npm run build`):**
   - **Built cleanly** (2,181 modules transformed into `frontend/dist/` with 0 build errors).
3. **Live Dev Stack Check (`http://localhost:3000` → Vite Proxy → `http://127.0.0.1:5001` → MySQL `diabetes_db`):**
   - `GET /api/models` → **HTTP 200**
   - `GET /api/models/feature-importance` → **HTTP 200**
   - `GET /api/history/stats` → **HTTP 200**

---

## 6. Sir Ko Live Demo Kaise Dena Hai (Step-by-Step 3-Minute Flow)

1. **Start Servers (Agar already chal rahe hain toh skip karein):**
   - Backend: `cd backend && ./venv/bin/python app.py` (runs on `http://127.0.0.1:5001`)
   - Frontend: `cd frontend && npm run dev` (runs on `http://localhost:3000`)
2. **Step 1 — Home Page (`/`):**
   - *"Sir, pehle ek hi model se prediction hota tha. Ab form par model selection bhi hai aur submission par backend saare 5 models chalata hai."*
   - **High-Risk Sample** click karein → **Run Risk Assessment** dabayein.
3. **Step 2 — Result Page (`/result`):**
   - **Multi-Model Ensemble Consensus** dikhayein: *"Dekhiye 5/5 models ne High Risk agree kiya, aur kisi bhi model (e.g. RandomForest) par click karne par uska apna SHAP explanation live update hota hai."*
   - **What-If Risk Simulator** sliders slide karein (Glucose 183 → 115 aur BMI 33.6 → 24.5): *"Sir, yeh counterfactual simulator hai — bina database mein spam record save kiye patient live dekh sakta hai ki Glucose aur BMI control karne se risk kitna drop hota hai."*
   - **Print / PDF Report** click karke clean printable layout dikhayein.
4. **Step 3 — Batch CSV Page (`/batch`):**
   - **Download Sample CSV** click karein → wahi file upload karke **Run Batch Screening** dabayein → summary tiles + per-patient top SHAP drivers + **Export Results CSV** dikhayein.
5. **Step 4 — History & Analytics (`/history`):**
   - Top par analytics cards + risk distribution chart dikhayein, **Export CSV** dikhayein, aur kisi record par **Report** click karke dikhayein ki purana SHAP breakdown bhi dobara open hota hai.
6. **Step 5 — Model Metrics (`/models`):**
   - Table mein `10-Fold CV AUC` + `Tuned Hyperparameters`, Radar chart, aur neeche **Global Feature Importance (`XGBoost` vs `RandomForest`)** dikhayein.

---

### Quick Viva Q&A (Agar Sir Poochein)

- **Q: What-If simulator chalane par history table mein duplicate records kyun nahi bante?**
  **A:** Kyunki What-If calls `POST /api/predict` ko `"save": false` flag ke saath bhejti hain; backend inference aur SHAP compute karta hai par MySQL `db.session.add()` skip kar deta hai.
- **Q: Batch CSV mein alag-alag column capitalization (jaise `Glucose` vs `glucose`) kaise handle hota hai?**
  **A:** Backend ke `normalize_input_keys()` helper mein case-insensitive alias mapping hai jo Pima TitleCase, snake_case, aur camelCase sabko canonical format mein convert karke `validate_input()` se verify karta hai.
- **Q: Port 5000 ki jagah 5001 kyun use kiya?**
  **A:** macOS par Apple AirPlay Receiver (`AirTunes`) default port 5000 par `403 Forbidden` return karta hai, isliye local dev backend ko configurable port `5001` par move kiya gaya jabki Docker deployment unchanged hai.


---

## 7. Project Abhi Kis Phase Mein Hai? (Training vs Testing vs Deployment)

Agar Sir poochein ki **"Abhi project kis stage par hai?"**, toh aap confidently yeh breakdown bata sakte ho:

```
[1. Data & Training] ✅ Done  ──▶  [2. Integration & Testing] ✅ Current Phase  ──▶  [3. Final Demo / Deployment] 🚀 Ready
```

1. **Model Training Phase — ✅ Completed:**
   - Primary Pima dataset (`backend/data/diabetes.csv`) par sabhi 5 ML models (`XGBoost`, `RandomForest`, `LogisticRegression`, `SVM`, `KNN`), unke 5 SHAP explainers, `preprocessor.pkl`, aur `metrics_report.json` already train aur serialize ho chuke hain (`backend/saved_models/` mein saved hain).
2. **Testing & Verification Phase — ✅ Current Phase (Active):**
   - Hum abhi **Integration Testing, UI-API Verification, aur Capstone Demo Polish** phase mein hain:
     - **Unit & API Tests:** `23 / 23` pytest tests pass (`test_preprocessing.py`, `test_api.py`, `test_custom_training.py`).
     - **Frontend Production Build:** `npm run build` (`vite build`) pass.
     - **End-to-End Local Stack:** React (`:3000`) ↔ Flask (`:5001`) ↔ MySQL (`diabetes_db`) live verified.
   - *(Optional Custom Model: `ml/train_custom.py` ready hai aur tested hai, bas default workspace mein abhi uska `.joblib` manually run nahi kiya gaya hai — isliye `/models` page par "Not Trained Yet" dikhta hai jab tak aap khud command run na karein.)*
3. **Next Step (Deployment / Final Submission):**
   - Sir ke feedback ke baad Docker (`docker-compose up --build`) ya cloud hosting par deploy kar sakte hain.

---

## 8. Khud Se Model Kaise Train Karein? (Step-by-Step Guide)

Project mein model train karne ke **2 tarike** hain:
- **Method A:** Poora 5-Model + SHAP system retrain karna (`ml/train.py`)
- **Method B:** Apne kisi bhi naye CSV dataset par custom pipeline train karna (`ml/train_custom.py`)

### Method A: Main 5-Model + SHAP Pipeline Train Karna (`backend/ml/train.py`)

Jab bhi aap `backend/data/diabetes.csv` update karein ya models ko dubara from-scratch train karna chahein, yeh steps follow karein:

1. **Terminal mein `backend/` folder par jayein aur virtual environment check karein:**
   ```bash
   cd /Users/ankitmeena/Desktop/Capstone/capstone/backend
   source venv/bin/activate
   ```
2. **Dataset verify karein (`backend/data/diabetes.csv`):**
   - Ismein yeh exact 8 feature columns + 1 binary `Outcome` (`0`/`1`) column hona chahiye:
     `Pregnancies, Glucose, BloodPressure, SkinThickness, Insulin, BMI, DiabetesPedigreeFunction, Age, Outcome`
3. **Training script run karein:**
   ```bash
   python ml/train.py
   ```
   **Is command ke andar step-by-step kya hoga:**
   1. `ml/preprocess.py` (`prepare_data`) chalega: impossible `0` values (`Glucose`, `BloodPressure`, `SkinThickness`, `Insulin`, `BMI`) `NaN` banengi → 80/20 stratified train-test split → `SimpleImputer(median)` + `StandardScaler` sirf train data par fit hoga → training set par `SMOTE` class balance karega.
   2. `StratifiedKFold(n_splits=10)` + `GridSearchCV` (scoring=`roc_auc`) har ek model par chalega (`LogisticRegression`, `RandomForest`, `XGBoost`, `SVM`, `KNN`).
   3. Test set par Accuracy, Precision, Recall, F1, aur ROC-AUC calculate hoga.
   4. Har model ke liye SHAP explainer (`TreeExplainer` / `LinearExplainer` / `KernelExplainer`) banega.
   5. `backend/saved_models/` mein yeh files generate/update hongi:
      - `<ModelName>_model.pkl` (5 files)
      - `<ModelName>_explainer.pkl` (5 files)
      - `preprocessor.pkl`
      - `metrics_report.json`
4. **Training ke baad verify & server restart karein:**
   ```bash
   ./venv/bin/pytest tests -v
   ```
   - Agar Flask backend (`python app.py`) pehle se chal raha hai, toh usse **stop (`Ctrl+C`) karke dubara start** karein taaki `_cache` purane `.pkl` ki jagah naye trained models load kare.

---

### Method B: Apne Khud Ke CSV Dataset Par Custom Model Train Karna (`backend/ml/train_custom.py`)

Agar aapke paas koi **naya diabetes CSV dataset** hai (chahe columns alag hon), toh aap bina main models ko chhede ek alag custom pipeline train kar sakte hain:

1. **Apni CSV file `backend/data/` mein rakhein** (example: `backend/data/my_diabetes.csv`).
2. **Training command chalayein:**
   ```bash
   cd /Users/ankitmeena/Desktop/Capstone/capstone/backend
   ./venv/bin/python ml/train_custom.py --data data/diabetes.csv --target Outcome --overwrite
   ```
   *(Apne dataset ke hisaab se `--data` aur `--target` column ka exact naam change kar lein. Agar pehle se custom model saved hai toh `--overwrite` lagana zaroori hai.)*

   **Useful optional flags:**
   - `--test-size 0.2` — Test split ratio (default `0.2`)
   - `--random-state 42` — Reproducibility seed (default `42`)
   - `--output saved_models/custom_diabetes_pipeline.joblib` — Custom output path

3. **Output files jo banengi:**
   - `backend/saved_models/custom_diabetes_pipeline.joblib` (ColumnTransformer + SimpleImputer + StandardScaler/OneHotEncoder + LogisticRegression pipeline)
   - `backend/saved_models/custom_diabetes_pipeline_metadata.json` (metrics, feature names, target column, training date)
4. **UI aur API par turant verify karein:**
   - Browser mein `http://localhost:3000/models` refresh karein — **Custom Dataset Pipeline Status** card automatically **"Not Trained Yet"** se badalkar **"Custom Model Active"** ho jayega aur uski Accuracy, ROC-AUC, Features count dikhayega!
   - Backend API endpoints bhi active ho jayenge:
     - `GET /api/models/custom` (metadata & metrics dekhne ke liye)
     - `POST /api/predict/custom` (custom model se prediction lene ke liye)
