import React from 'react';

import { formatModelName } from '../forecastModels';

const ModelComparisonCard = ({ modelBreakdown, modelsUsed, confidence }) => {
    if (!modelBreakdown || !Array.isArray(modelsUsed)) return null;
    const models = modelsUsed.filter(model => {
        const prices = modelBreakdown[model];
        return Array.isArray(prices) && prices.length > 0 && prices.every(Number.isFinite);
    });
    if (!models.length) return null;
    const showAgreement = models.length > 1 && models.length === modelsUsed.length && Number.isFinite(confidence);

    return (
        <div className="ui-panel mt-8 animate-fade-in p-6">
            <p className="ui-section-label mb-3">Ensemble Breakdown</p>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between mb-6">
                <div>
                    <h3 className="text-xl font-semibold text-mm-text-primary flex items-center">
                        <svg className="w-6 h-6 mr-2 text-mm-accent-primary" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
                        </svg>
                        Model Comparison
                    </h3>
                    <p className="text-sm text-mm-text-secondary mt-1">
                        Showing {models.length} statistical and ML models
                    </p>
                </div>
                {showAgreement && <div className="sm:text-right">
                    <div className="text-3xl font-bold text-mm-accent-primary">
                        {confidence}/100
                    </div>
                    <p className="text-xs text-mm-text-tertiary">Next-session model agreement</p>
                </div>}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {models.map(model => (
                    <div key={model} className="ui-panel-subtle p-4">
                        <div className="flex items-center justify-between mb-3">
                            <div className="flex items-center">
                                <div>
                                    <h4 className="text-sm font-semibold text-mm-text-primary">
                                        {formatModelName(model)}
                                    </h4>
                                    <p className="text-xs text-mm-text-tertiary">
                                        {modelBreakdown[model].length} trading-session forecast
                                    </p>
                                </div>
                            </div>
                        </div>
                        <div className="mt-3 pt-3 border-t border-mm-border">
                            <div className="text-center">
                                <p className="text-xs text-mm-text-tertiary mb-1">Avg. Prediction</p>
                                <p className="text-2xl font-bold text-mm-accent-primary">
                                    ${(modelBreakdown[model].reduce((a, b) => a + b, 0) / modelBreakdown[model].length).toFixed(2)}
                                </p>
                            </div>
                        </div>
                        {/* Show first and last prediction */}
                        <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                            <div className="text-center">
                                <p className="text-mm-text-tertiary">Day 1</p>
                                <p className="font-medium text-mm-text-primary">
                                    ${modelBreakdown[model][0]}
                                </p>
                            </div>
                            <div className="text-center">
                                <p className="text-mm-text-tertiary">Day {modelBreakdown[model].length}</p>
                                <p className="font-medium text-mm-text-primary">
                                    ${modelBreakdown[model][modelBreakdown[model].length - 1]}
                                </p>
                            </div>
                        </div>
                    </div>
                ))}
            </div>

            <div className="mt-4 pt-4 border-t border-mm-border">
                <div className="flex items-center text-sm text-mm-text-secondary">
                    <svg className="w-4 h-4 mr-2 text-mm-accent-primary" fill="currentColor" viewBox="0 0 20 20">
                        <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z" clipRule="evenodd" />
                    </svg>
                    <span>
                        Agreement measures how closely models predict the next close. Models can agree and still be wrong.
                        The ensemble uses recent validation errors to weight forecasts and falls back to equal weights when calibration fails.
                    </span>
                </div>
            </div>
        </div>
    );
};

export default ModelComparisonCard;
