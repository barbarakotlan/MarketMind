import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import PredictionsPage from './PredictionsPage';
import { NavigationProvider } from '../context/NavigationContext';
import { API_ENDPOINTS, apiRequest } from '../config/api';

vi.mock('./ui/StockPredictionCard', () => ({ default: () => <div data-testid="stock-prediction-card" /> }));
vi.mock('./charts/PredictionChart', () => ({ default: () => <div data-testid="prediction-chart" /> }));
vi.mock('./ui/ModelComparisonCard', () => ({ default: () => <div data-testid="model-comparison-card" /> }));

vi.mock('../config/api', () => ({
    API_ENDPOINTS: {
        PREDICTION_MODELS: '/predict/models',
        PREDICT: vi.fn((model, ticker) => `/predict/${model}/${ticker}`),
        PREDICT_ENSEMBLE: vi.fn((ticker) => `/predict/ensemble/${ticker}`),
    },
    apiRequest: vi.fn(),
}));

const forecast = {
    recentDate: '2026-03-12',
    recentClose: 100,
    recentPredicted: 101,
    predictions: ['13', '16', '17', '18', '19', '20', '23'].map(day => ({
        date: `2026-03-${day}`, predictedClose: 101,
    })),
};

describe('PredictionsPage', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        API_ENDPOINTS.PREDICT.mockImplementation((model, ticker) => `/predict/${model}/${ticker}`);
        API_ENDPOINTS.PREDICT_ENSEMBLE.mockImplementation((ticker) => `/predict/ensemble/${ticker}`);
        apiRequest.mockResolvedValue(forecast);
    });

    test('late responses cannot overwrite a new ticker or appear under another model', async () => {
        let resolveOld;
        apiRequest.mockReturnValueOnce(new Promise(resolve => { resolveOld = resolve; }));
        render(<NavigationProvider><PredictionsPage /></NavigationProvider>);
        const ticker = screen.getByLabelText('Stock ticker');
        fireEvent.change(ticker, { target: { value: 'AAPL' } });
        fireEvent.click(screen.getByRole('button', { name: 'Predict' }));
        expect(screen.getByRole('status')).toBeInTheDocument();
        fireEvent.change(ticker, { target: { value: ' msft ' } });
        fireEvent.click(screen.getByRole('button', { name: 'Predict' }));
        expect(await screen.findByText('$100')).toBeInTheDocument();
        expect(apiRequest).toHaveBeenLastCalledWith('/predict/ensemble/MSFT');
        await act(async () => resolveOld({ ...forecast, recentClose: 77 }));
        expect(screen.queryByText('$77')).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: 'Single Model' }));
        expect(screen.queryByTestId('prediction-chart')).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: 'Predict' }));
        expect(await screen.findByTestId('prediction-chart')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Random Forest' }));
        expect(screen.queryByTestId('prediction-chart')).toBeNull();
        expect(screen.getByRole('button', { name: 'Random Forest', pressed: true })).toBeInTheDocument();
    });

    test.each([[], [{ date: null, predictedClose: null }, ...forecast.predictions.slice(1)]].map(predictions => [predictions]))(
        'rejects incomplete forecasts and allows a retry', async predictions => {
            apiRequest.mockResolvedValueOnce({ ...forecast, predictions });
            render(<NavigationProvider><PredictionsPage /></NavigationProvider>);
            fireEvent.change(screen.getByLabelText('Stock ticker'), { target: { value: 'AAPL' } });
            fireEvent.click(screen.getByRole('button', { name: 'Predict' }));
            expect(await screen.findByRole('alert')).toHaveTextContent('unavailable');
            expect(screen.queryByTestId('prediction-chart')).toBeNull();
            fireEvent.click(screen.getByRole('button', { name: 'Predict' }));
            expect(await screen.findByTestId('prediction-chart')).toBeInTheDocument();
            expect(screen.queryByRole('alert')).toBeNull();
        }
    );

    test('uses the ensemble endpoint by default', async () => {
        render(<NavigationProvider><PredictionsPage /></NavigationProvider>);

        expect(screen.getByText(/7 trading-session price predictions/i)).toBeInTheDocument();

        fireEvent.change(screen.getByPlaceholderText(/enter stock ticker/i), {
            target: { value: 'AAPL' },
        });
        fireEvent.click(screen.getByRole('button', { name: 'Predict' }));

        await waitFor(() => {
            expect(API_ENDPOINTS.PREDICT_ENSEMBLE).toHaveBeenCalledWith('AAPL');
        });
        expect(apiRequest).toHaveBeenCalled();
        expect(apiRequest.mock.calls[0][0]).toBe('/predict/ensemble/AAPL');
    });

    test.each([['LightGBM', 'CatBoost'], ['CatBoost', 'LightGBM']])(
        'only offers the available optional provider %s', async (available, unavailable) => {
            apiRequest.mockResolvedValueOnce({ optionalModels: { [available]: true, [unavailable]: false } });
            render(<NavigationProvider><PredictionsPage /></NavigationProvider>);
            fireEvent.click(screen.getByRole('button', { name: 'Single Model' }));
            expect(apiRequest).toHaveBeenCalledWith('/predict/models');
            expect(await screen.findByRole('button', { name: available })).toBeInTheDocument();
            expect(screen.queryByRole('button', { name: unavailable })).toBeNull();
        }
    );

    test('uses a valid default model in single-model mode', async () => {
        render(<NavigationProvider><PredictionsPage /></NavigationProvider>);

        fireEvent.change(screen.getByPlaceholderText(/enter stock ticker/i), {
            target: { value: 'AAPL' },
        });
        fireEvent.click(screen.getByRole('button', { name: 'Single Model' }));
        fireEvent.click(screen.getByRole('button', { name: 'Predict' }));

        await waitFor(() => {
            expect(API_ENDPOINTS.PREDICT).toHaveBeenCalledWith('LinReg', 'AAPL');
        });
        expect(apiRequest).toHaveBeenCalled();
        expect(apiRequest).toHaveBeenCalledWith('/predict/LinReg/AAPL');
    });

    test('uses the selected single model', async () => {
        render(<NavigationProvider><PredictionsPage /></NavigationProvider>);

        fireEvent.change(screen.getByPlaceholderText(/enter stock ticker/i), {
            target: { value: 'AAPL' },
        });
        fireEvent.click(screen.getByRole('button', { name: 'Single Model' }));
        fireEvent.click(screen.getByRole('button', { name: 'Random Forest' }));
        fireEvent.click(screen.getByRole('button', { name: 'Predict' }));

        await waitFor(() => {
            expect(API_ENDPOINTS.PREDICT).toHaveBeenCalledWith('RandomForest', 'AAPL');
        });
        expect(apiRequest).toHaveBeenCalled();
        expect(apiRequest).toHaveBeenCalledWith('/predict/RandomForest/AAPL');
    });
});
