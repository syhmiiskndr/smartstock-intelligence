# Weight model report

402 fruit photos of 61 different fruit (apple: 23, banana: 19, orange: 19), sizes in cm, 5-fold cross-validation split by fruit.
Dropped (other unit): 0

| model | mean error (g) | mean error (%) | within 10% | within 20% |
|---|---|---|---|---|
| typical weight per fruit (today) | 58 | 26% | 9% | 21% |
| average weight of that fruit (no size) | 20 | 10% | 56% | 90% |
| Ridge, no PCA | 17 | 8% | 70% | 95% |
| PCA(1) + Ridge | 35 | 18% | 42% | 69% |
| PCA(2) + Ridge | 19 | 10% | 60% | 89% |
| PCA(3) + Ridge | 20 | 10% | 54% | 89% |
| PCA(4) + Ridge | 20 | 10% | 56% | 89% |
| PCA(5) + Ridge **(saved)** | 17 | 8% | 70% | 95% |
| PCA(6) + Ridge | 17 | 8% | 70% | 95% |
| PCA(7) + Ridge | 17 | 8% | 70% | 95% |
| PCA(8) + Ridge | 17 | 8% | 70% | 95% |
| PCA(9) + Ridge | 17 | 8% | 70% | 95% |
| PCA(10) + Ridge | 17 | 8% | 70% | 95% |

PCA: 5 components keep 100% of the variance (52%, 25%, 12%, 10%, 1%).

Saved weight_model.json - copy it to ai/service/models/.
