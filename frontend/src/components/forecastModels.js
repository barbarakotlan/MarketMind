const MODEL_LABELS = {
    ensemble: 'Ensemble',
    auto_arima: 'AutoARIMA',
    naive: 'Naive',
    seasonal_naive_5: 'Seasonal Naive (5)',
    linear_regression: 'Linear Regression',
    random_forest: 'Random Forest',
    xgboost: 'XGBoost',
    gradient_boosting: 'Gradient Boosting',
    lightgbm: 'LightGBM',
    catboost: 'CatBoost',
    lstm: 'LSTM',
    transformer: 'Transformer',
};

export const formatModelName = (modelName) => (
    MODEL_LABELS[modelName] || modelName.replace(/_/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase())
);
