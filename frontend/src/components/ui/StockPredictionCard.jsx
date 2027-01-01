import React from 'react';

const StockPredictionCard = ({ data }) => {
    const change = data.recentClose > 0 && Number.isFinite(data.recentPredicted)
        ? ((data.recentPredicted - data.recentClose) / data.recentClose) * 100
        : null;
    const changeColor = change > 0 ? 'text-mm-positive' : change < 0 ? 'text-mm-negative' : 'text-mm-text-secondary';
    const projected = Number.isFinite(change) ? `${change > 0 ? '+' : ''}${change.toFixed(2)}%` : 'Unavailable';

    const DataRow = ({ label, value }) => (
        <div className="flex justify-between py-3 border-b border-mm-border last:border-b-0">
            <span className="text-sm text-mm-text-secondary">{label}</span>
            <span className="text-sm font-medium text-mm-text-primary">{value}</span>
        </div>
    );

    return (
        <div className="ui-panel mt-8 animate-fade-in p-6">
            <p className="ui-section-label mb-3">Forecast Review</p>
            <div className="flex flex-col gap-3 sm:flex-row sm:justify-between sm:items-start">
                <div>
                    <h2 className="break-words text-2xl font-semibold text-mm-text-primary">
                        {data.companyName} ({data.symbol})
                    </h2>
                </div>
                <div className="sm:text-right">
                    <div className={`flex items-center sm:justify-end text-lg font-semibold ${changeColor}`}>
                        <span>Projected next-session change {projected}</span>
                    </div>
                </div>
            </div>
            <div className="mt-6 space-y-2">
                {data.predictions.map((item) => (
                    <DataRow
                    key={item.date} // unique key for React
                    label={item.date}
                    value={`$${item.predictedClose.toFixed(2)}`}
                    />
                ))}
            </div>

        </div>
    );
};

export default StockPredictionCard;
