import React, { useState, useEffect, useRef } from 'react';
import StockPredictionCard from './ui/StockPredictionCard';
import PredictionChart from './charts/PredictionChart';
import ModelComparisonCard from './ui/ModelComparisonCard';
import { API_ENDPOINTS, apiRequest } from '../config/api';
import { useApiData } from '../hooks/useApiData';
import { useNavigation } from '../context/NavigationContext';

const DEFAULT_SINGLE_MODEL = 'LinReg';

const isSessionDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value));

const isCompleteForecast = data => (
    isSessionDate(data?.recentDate) && Number.isFinite(data.recentClose) && data.recentClose > 0 && Number.isFinite(data.recentPredicted)
    && Array.isArray(data.predictions) && data.predictions.length === 7
    && data.predictions.every((point, index) => isSessionDate(point?.date)
        && point.date > (index ? data.predictions[index - 1].date : data.recentDate)
        && Number.isFinite(point.predictedClose) && point.predictedClose > 0)
);

const PredictionsPage = () => {
    const { sharedTicker: initialTicker, clearTicker: onConsumeInitialTicker } = useNavigation();
    const [ticker, setTicker] = useState('');
    const [predictionData, setPredictionData] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [useEnsemble, setUseEnsemble] = useState(true);
    const [useModel, setUseModel] = useState(DEFAULT_SINGLE_MODEL);

    const requestId = useRef(0);

    const resetForecast = () => {
        requestId.current += 1;
        setLoading(false);
        setPredictionData(null);
        setError('');
    };

    const selectModel = (model) => {
        if (model !== useModel) resetForecast();
        setUseModel(model);
    };

    const { data: modelInfo, refetch: fetchModels } = useApiData(
        () => apiRequest(API_ENDPOINTS.PREDICTION_MODELS), [], { immediate: false }
    );

    const buildPredictionEndpoint = (searchTicker) => {
        const selectedModel = useModel || DEFAULT_SINGLE_MODEL;
        return useEnsemble
            ? API_ENDPOINTS.PREDICT_ENSEMBLE(searchTicker.toUpperCase())
            : API_ENDPOINTS.PREDICT(selectedModel, searchTicker.toUpperCase());
    };

    useEffect(() => {
        if (initialTicker && initialTicker.trim()) {
            setTicker(initialTicker.trim().toUpperCase());
            fetchPredictions(initialTicker);
            if (onConsumeInitialTicker) onConsumeInitialTicker();
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [initialTicker, useEnsemble]);

    const fetchPredictions = async (searchTicker) => {
        const id = ++requestId.current;
        setLoading(true);
        setError('');
        setPredictionData(null);

        try {
            const data = await apiRequest(buildPredictionEndpoint(searchTicker.trim()));
            if (id !== requestId.current) return;
            if (!isCompleteForecast(data)) {
                setError('A complete seven-session forecast is unavailable. Try again or choose another ticker.');
                return;
            }
            setPredictionData(data);
        } catch (err) {
            if (id === requestId.current) {
                setError(err.message || 'Could not fetch predictions. Check the ticker and try again.');
            }
        } finally {
            if (id === requestId.current) setLoading(false);
        }
    };

    const handleSearch = async (e) => {
        e.preventDefault();

        if (!ticker.trim()) {
            setError('Please enter a stock ticker');
            return;
        }

        fetchPredictions(ticker);
    };

    const handleSelectEnsembleMode = () => {
        if (!useEnsemble) resetForecast();
        setUseEnsemble(true);
    };

    const handleSelectSingleModelMode = () => {
        if (useEnsemble) resetForecast();
        setUseEnsemble(false);
        if (!modelInfo) fetchModels();
        if (!useModel) {
            setUseModel(DEFAULT_SINGLE_MODEL);
        }
    };

    const modeButtonClass = (active) => (
        active
            ? 'rounded-control border border-mm-accent-primary/20 bg-mm-accent-primary/10 px-4 py-2 font-semibold text-mm-accent-primary'
            : 'rounded-control border border-mm-border bg-mm-surface px-4 py-2 font-semibold text-mm-text-secondary transition hover:bg-mm-surface-subtle hover:text-mm-text-primary'
    );

    const modelButtonClass = (active) => (
        active
            ? 'rounded-control bg-mm-accent-primary px-3 py-2 text-white ring-2 ring-mm-accent-primary/25'
            : 'rounded-control border border-mm-border bg-mm-surface px-3 py-2 text-mm-text-secondary transition hover:bg-mm-surface-subtle hover:text-mm-text-primary'
    );

    return (
        <div className="ui-page animate-fade-in space-y-8">
            <div className="ui-page-header text-center">
                <h1 className="ui-page-title mb-2">Stock Price Predictions</h1>
                <p className="ui-page-subtitle">
                    Get 7 trading-session price predictions powered by a unified forecasting stack
                </p>
            </div>

            <div className="ui-panel p-6">
                <form onSubmit={handleSearch} className="space-y-4">
                    <div className="flex gap-4 flex-col md:flex-row">
                        <div className="flex-1">
                            <div className="relative">
                                <input
                                    type="text"
                                    value={ticker}
                                    aria-label="Stock ticker"
                                    onChange={(e) => {
                                        resetForecast();
                                        setTicker(e.target.value.toUpperCase());
                                    }}
                                    placeholder="Enter stock ticker (e.g., AAPL, TSLA, MSFT)"
                                    className="ui-input pl-12 text-lg"
                                />
                                <svg
                                    className="absolute left-4 top-1/2 transform -translate-y-1/2 text-mm-text-tertiary w-5 h-5"
                                    fill="none"
                                    stroke="currentColor"
                                    viewBox="0 0 24 24"
                                >
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                                </svg>
                            </div>
                        </div>
                        <button
                            type="submit"
                            disabled={loading}
                            className={`${loading ? 'ui-button-secondary cursor-not-allowed opacity-60' : 'ui-button-primary'} px-8 py-3`}
                        >
                            {loading ? 'Predicting...' : 'Predict'}
                        </button>
                    </div>

                    <div className="flex flex-wrap items-center justify-center gap-3">
                        <button
                            type="button"
                            aria-pressed={useEnsemble}
                            onClick={handleSelectEnsembleMode}
                            className={`flex items-center ${modeButtonClass(useEnsemble)}`}
                        >
                            <svg className="w-5 h-5 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    strokeWidth={2}
                                    d="M9 3v2m6-2v2M9 19v2m6-2v2M5 9H3m2 6H3m18-6h-2m2 6h-2M7 19h10a2 2 0 002-2V7a2 2 0 00-2-2H7a2 2 0 00-2 2v10a2 2 0 002 2zM9 9h6v6H9V9z"
                                />
                            </svg>
                            Ensemble Mode (Validation Weighted)
                        </button>
                        <button
                            type="button"
                            aria-pressed={!useEnsemble}
                            onClick={handleSelectSingleModelMode}
                            className={`flex items-center ${modeButtonClass(!useEnsemble)}`}
                        >
                            <svg className="w-5 h-5 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    strokeWidth={2}
                                    d="M9 3v2m6-2v2M9 19v2m6-2v2M5 9H3m2 6H3m18-6h-2m2 6h-2M7 19h10a2 2 0 002-2V7a2 2 0 00-2-2H7a2 2 0 00-2 2v10a2 2 0 002 2zM9 9h6v6H9V9z"
                                />
                            </svg>
                            Single Model
                        </button>
                        {!useEnsemble && (
                            <div className="flex flex-wrap gap-3">
                                <button type="button" aria-pressed={useModel === 'LinReg'} onClick={() => selectModel('LinReg')} className={modelButtonClass(useModel === 'LinReg')}>
                                    Linear Regression
                                </button>
                                <button type="button" aria-pressed={useModel === 'RandomForest'} onClick={() => selectModel('RandomForest')} className={modelButtonClass(useModel === 'RandomForest')}>
                                    Random Forest
                                </button>
                                <button type="button" aria-pressed={useModel === 'XGBoost'} onClick={() => selectModel('XGBoost')} className={modelButtonClass(useModel === 'XGBoost')}>
                                    XGBoost
                                </button>
                                <button type="button" aria-pressed={useModel === 'GradientBoosting'} onClick={() => selectModel('GradientBoosting')} className={modelButtonClass(useModel === 'GradientBoosting')}>
                                    Gradient Boosting
                                </button>
                                {['LightGBM', 'CatBoost'].map(model => modelInfo?.optionalModels?.[model] && (
                                    <button key={model} type="button" aria-pressed={useModel === model} onClick={() => selectModel(model)} className={modelButtonClass(useModel === model)}>
                                        {model}
                                    </button>
                                ))}
                                <button type="button" aria-pressed={useModel === 'LSTM'} onClick={() => selectModel('LSTM')} className={modelButtonClass(useModel === 'LSTM')}>
                                    LSTM
                                </button>
                                <button type="button" aria-pressed={useModel === 'Transformer'} onClick={() => selectModel('Transformer')} className={modelButtonClass(useModel === 'Transformer')}>
                                    Transformer
                                </button>
                            </div>
                        )}
                    </div>
                </form>
            </div>
            {error && (
                <div role="alert" className="rounded-card border border-mm-negative/20 bg-mm-negative/10 px-6 py-4 animate-fade-in">
                    <p className="font-medium text-mm-negative">{error}</p>
                </div>
            )}

            {loading && (
                <div role="status" className="text-center py-12 animate-fade-in">
                    <div className="inline-block animate-spin rounded-full h-12 w-12 border-4 border-mm-accent-primary border-t-transparent"></div>
                    <p className="mt-4 text-mm-text-secondary">Analyzing stock data and generating predictions...</p>
                </div>
            )}

            {predictionData && !loading && (
                <div className="animate-fade-in space-y-6">
                    <div className="ui-panel-elevated p-6">
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                            <div className="text-center">
                                <p className="text-sm text-mm-text-secondary mb-1">Recent Date</p>
                                <p className="text-xl font-semibold text-mm-text-primary">{predictionData.recentDate}</p>
                            </div>
                            <div className="text-center">
                                <p className="text-sm text-mm-text-secondary mb-1">Actual Close</p>
                                <p className="text-xl font-semibold text-mm-positive">${predictionData.recentClose}</p>
                            </div>
                            <div className="text-center">
                                <p className="text-sm text-mm-text-secondary mb-1">Next Session Close (Forecast)</p>
                                <p className="text-xl font-semibold text-mm-accent-primary">${predictionData.recentPredicted}</p>
                            </div>
                        </div>
                    </div>

                    <PredictionChart predictionData={predictionData} />

                    {useEnsemble && predictionData.modelBreakdown && (
                        <ModelComparisonCard
                            modelBreakdown={predictionData.modelBreakdown}
                            modelsUsed={predictionData.modelsUsed}
                            confidence={predictionData.confidence}
                        />
                    )}

                    <StockPredictionCard data={predictionData} />

                    <div className="ui-panel-subtle p-4">
                        <h3 className="font-semibold text-mm-accent-primary mb-2">About These Predictions</h3>
                        <ul className="text-sm text-mm-text-secondary space-y-1">
                            <li>• Predictions are based on historical price patterns using machine learning</li>
                            <li>• Projected change compares the next forecast with the most recent close.</li>
                            <li>• Use predictions as one of many tools for investment research</li>
                            <li>• Past performance does not guarantee future results</li>
                        </ul>
                    </div>
                </div>
            )}

            {!predictionData && !loading && !error && (
                <div className="ui-panel-subtle text-center py-16 animate-fade-in">
                    <div className="inline-block p-6 rounded-full bg-mm-surface mb-4 border border-mm-border">
                        <svg className="w-16 h-16 text-mm-text-tertiary" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
                        </svg>
                    </div>
                    <h3 className="text-xl font-semibold text-mm-text-primary mb-2">
                        Enter a stock ticker to see predictions
                    </h3>
                    <p className="text-mm-text-secondary">
                        Get 7 trading-session price forecasts for any U.S. stock
                    </p>
                </div>
            )}
        </div>
    );
};

export default PredictionsPage;
