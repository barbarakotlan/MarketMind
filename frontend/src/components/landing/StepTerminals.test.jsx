import { render, screen } from '@testing-library/react';
import StepTerminals from './StepTerminals';

// framer-motion's whileInView relies on IntersectionObserver (absent in jsdom),
// and the terminal typer runs timers; stub the observer and use fake timers so
// the static content renders deterministically.
beforeAll(() => {
    global.IntersectionObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
    };
});

beforeEach(() => {
    vi.useFakeTimers();
});

afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
});

describe('StepTerminals', () => {
    test('shows a reproducible simulated forecast without invented performance scores', () => {
        render(<StepTerminals />);
        const forecast = screen.getByText(/marketmind forecast AAPL/);
        expect(forecast).toHaveTextContent('Gradient boosting');
        expect(forecast).toHaveTextContent('$274.08 (+1.73%)');
        expect(forecast).not.toHaveTextContent(/accuracy|confidence/i);
        expect(screen.queryByText(/marketmind trade/)).not.toBeInTheDocument();
    });

    test('renders the three how-it-works step titles', () => {
        render(<StepTerminals />);
        expect(screen.getByText('Check the Quote')).toBeInTheDocument();
        expect(screen.getByText('Explore the Forecast')).toBeInTheDocument();
        expect(screen.getByText('Try a Paper Trade')).toBeInTheDocument();
    });
});
