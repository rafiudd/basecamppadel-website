#!/usr/bin/env python3
"""
Evaluates Reference #2: guillecartes/Padel-Shot-Classification-and-Dataset
- 2,328 recorded padel strokes across 13 shot classes
- Compares Decision Tree, KNN, SVM (RBF), MLP, and PyTorch 1D-CNN
- Evaluates BOTH random stratified split (70/30, matching repo) and GroupKFold by player `id`
  (measuring real unseen-player generalization!)
- Maps all 13 classes to Basecamp Padel PROD Master Teknik (`coaching_skills`).
"""
import json
import time
from pathlib import Path

import numpy as np
import pandas as pd
import torch
import torch.nn as nn
from sklearn.metrics import accuracy_score, classification_report, f1_score
from sklearn.model_selection import GroupShuffleSplit, train_test_split
from sklearn.neighbors import KNeighborsClassifier
from sklearn.neural_network import MLPClassifier
from sklearn.preprocessing import StandardScaler
from sklearn.svm import SVC
from sklearn.tree import DecisionTreeClassifier

CLASSES_CODE = ["D", "R", "DP", "RP", "GD", "GR", "GDP", "GRP", "VD", "VR", "B", "RM", "S"]
CLASSES_MAPPING = {
    "D": {"es": "Derecha (Forehand)", "master_teknik": "Forehand", "category": "Groundstroke"},
    "R": {"es": "Revés (Backhand)", "master_teknik": "Backhand", "category": "Groundstroke"},
    "DP": {"es": "Derecha Pared (Backwall FH)", "master_teknik": "Backwall FH", "category": "Kaca / dinding"},
    "RP": {"es": "Revés Pared (Backwall BH)", "master_teknik": "Backwall BH", "category": "Kaca / dinding"},
    "GD": {"es": "Globo Derecha (FH Lob)", "master_teknik": "Lob", "category": "Pukulan variasi"},
    "GR": {"es": "Globo Revés (BH Lob)", "master_teknik": "Lob", "category": "Pukulan variasi"},
    "GDP": {"es": "Globo Derecha Pared (Backwall FH Lob)", "master_teknik": "Lob", "category": "Pukulan variasi"},
    "GRP": {"es": "Globo Revés Pared (Backwall BH Lob)", "master_teknik": "Lob", "category": "Pukulan variasi"},
    "VD": {"es": "Volea Derecha (Volley FH)", "master_teknik": "Volley FH", "category": "Di net"},
    "VR": {"es": "Volea Revés (Volley BH)", "master_teknik": "Volley BH", "category": "Di net"},
    "B": {"es": "Bandeja", "master_teknik": "Bandeja", "category": "Overhead"},
    "RM": {"es": "Remate (Smash)", "master_teknik": "Smash datar", "category": "Overhead"},
    "S": {"es": "Saque (Serve)", "master_teknik": "Servis", "category": "Servis & return"},
}


class PadelConv1D(nn.Module):
    def __init__(self, n_classes: int = 13):
        super().__init__()
        self.net = nn.Sequential(
            nn.Conv1d(6, 64, kernel_size=3, padding=1),
            nn.ReLU(),
            nn.Conv1d(64, 64, kernel_size=3, padding=1),
            nn.ReLU(),
            nn.Dropout(0.3),
            nn.MaxPool1d(2),
            nn.Conv1d(64, 128, kernel_size=3, padding=1),
            nn.ReLU(),
            nn.AdaptiveAvgPool1d(4),
            nn.Flatten(),
            nn.Linear(128 * 4, 128),
            nn.ReLU(),
            nn.Dropout(0.3),
            nn.Linear(128, n_classes),
        )

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return self.net(x)


def train_eval_cnn1d(X_train: np.ndarray, y_train: np.ndarray, X_test: np.ndarray, y_test: np.ndarray) -> dict:
    torch.manual_seed(42)
    # Reshape (N, 240) -> (N, 6 channels [Ax,Ay,Az,Vx,Vy,Vz], 40 timesteps)
    Xtr = torch.tensor(X_train.reshape(-1, 6, 40), dtype=torch.float32)
    ytr = torch.tensor(y_train, dtype=torch.long)
    Xte = torch.tensor(X_test.reshape(-1, 6, 40), dtype=torch.float32)

    model = PadelConv1D(n_classes=13)
    opt = torch.optim.Adam(model.parameters(), lr=1e-3)
    loss_fn = nn.CrossEntropyLoss()

    ds = torch.utils.data.TensorDataset(Xtr, ytr)
    loader = torch.utils.data.DataLoader(ds, batch_size=32, shuffle=True)

    t0 = time.perf_counter()
    model.train()
    for _ in range(35):
        for xb, yb in loader:
            opt.zero_grad()
            loss = loss_fn(model(xb), yb)
            loss.backward()
            opt.step()
    train_s = time.perf_counter() - t0

    t1 = time.perf_counter()
    model.eval()
    with torch.no_grad():
        preds = model(Xte).argmax(dim=1).numpy()
    infer_ms = (time.perf_counter() - t1) * 1000.0

    return {
        "accuracy": round(float(accuracy_score(y_test, preds)), 4),
        "f1_macro": round(float(f1_score(y_test, preds, average="macro")), 4),
        "train_sec": round(train_s, 3),
        "infer_total_ms": round(infer_ms, 3),
        "preds": preds,
    }


def main():
    csv_path = Path("poc-ai/vendor/Padel-Shot-Classification-and-Dataset/Dataset.csv")
    df = pd.read_csv(csv_path)

    meta_cols = ["mano", "reves", "altura", "edad", "sexo", "nivel", "id", "numero_golpe", "tiempo_golpe"]
    feature_cols = [c for c in df.columns if c not in meta_cols + ["tipo_golpe"]]
    X_raw = df[feature_cols].to_numpy(dtype=np.float32)
    y = df["tipo_golpe"].to_numpy(dtype=np.int64)
    groups = df["id"].to_numpy(dtype=np.int64)

    X_tr, X_te, y_tr, y_te = train_test_split(X_raw, y, test_size=0.3, stratify=y, random_state=5)
    scaler = StandardScaler()
    X_tr_s = scaler.fit_transform(X_tr)
    X_te_s = scaler.transform(X_te)

    models = {
        "DecisionTree": DecisionTreeClassifier(max_depth=16, random_state=5),
        "KNN (k=5)": KNeighborsClassifier(n_neighbors=5),
        "SVM (RBF)": SVC(C=10.0, kernel="rbf", random_state=5),
        "Dense MLP": MLPClassifier(hidden_layer_sizes=(128, 64), max_iter=300, random_state=5),
    }

    stratified_results = {}
    best_preds = None
    for name, clf in models.items():
        t0 = time.perf_counter()
        clf.fit(X_tr_s, y_tr)
        train_s = time.perf_counter() - t0
        t1 = time.perf_counter()
        preds = clf.predict(X_te_s)
        infer_ms = (time.perf_counter() - t1) * 1000.0
        stratified_results[name] = {
            "accuracy": round(float(accuracy_score(y_te, preds)), 4),
            "f1_macro": round(float(f1_score(y_te, preds, average="macro")), 4),
            "train_sec": round(train_s, 3),
            "infer_total_ms": round(infer_ms, 3),
        }

    cnn_res = train_eval_cnn1d(X_tr_s, y_tr, X_te_s, y_te)
    best_preds = cnn_res.pop("preds")
    stratified_results["1D-CNN (PyTorch)"] = cnn_res

    # Unseen player split (GroupShuffleSplit by player `id`)
    gss = GroupShuffleSplit(n_splits=1, test_size=0.25, random_state=42)
    tr_idx, te_idx = next(gss.split(X_raw, y, groups))
    sc_g = StandardScaler()
    X_gtr = sc_g.fit_transform(X_raw[tr_idx])
    X_gte = sc_g.transform(X_raw[te_idx])
    svm_g = SVC(C=10.0, kernel="rbf", random_state=5).fit(X_gtr, y[tr_idx])
    p_g = svm_g.predict(X_gte)
    cnn_g = train_eval_cnn1d(X_gtr, y[tr_idx], X_gte, y[te_idx])
    cnn_g.pop("preds")

    per_class = classification_report(y_te, best_preds, target_names=CLASSES_CODE, output_dict=True)

    summary = {
        "dataset": "guillecartes/Padel-Shot-Classification-and-Dataset",
        "modality": "Wearable IMU (3-axis Accelerometer Ax/Ay/Az + 3-axis Gyroscope Vx/Vy/Vz, 40 samples/shot = 240 features)",
        "total_samples": int(len(df)),
        "unique_players": int(len(np.unique(groups))),
        "classes_count": 13,
        "classes_mapping_to_basecamp_master_teknik": CLASSES_MAPPING,
        "stratified_70_30_benchmark": stratified_results,
        "unseen_player_split_benchmark": {
            "SVM (RBF)": {
                "accuracy": round(float(accuracy_score(y[te_idx], p_g)), 4),
                "f1_macro": round(float(f1_score(y[te_idx], p_g, average="macro")), 4),
            },
            "1D-CNN (PyTorch)": {
                "accuracy": cnn_g["accuracy"],
                "f1_macro": cnn_g["f1_macro"],
            },
        },
        "cnn1d_per_class_f1": {
            code: {
                "f1": round(float(per_class[code]["f1-score"]), 4),
                "precision": round(float(per_class[code]["precision"]), 4),
                "recall": round(float(per_class[code]["recall"]), 4),
                "support": int(per_class[code]["support"]),
                "master_teknik": CLASSES_MAPPING[code]["master_teknik"],
            }
            for code in CLASSES_CODE
        },
    }

    out_path = Path("poc-ai/outputs/imu_shot_benchmark.json")
    out_path.write_text(json.dumps(summary, indent=2) + "\n")
    print(json.dumps(summary["stratified_70_30_benchmark"], indent=2))
    print("Unseen player split:", json.dumps(summary["unseen_player_split_benchmark"], indent=2))
    print(f"Saved -> {out_path}")


if __name__ == "__main__":
    main()
