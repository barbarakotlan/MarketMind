import { Chart } from 'chart.js';
import './ActualVsPredictedChart';

// Chart.js is deliberately not mocked. /performance loads this chart on its own,
// so it cannot rely on another page having registered these parts first.
describe('ActualVsPredictedChart', () => {
    test.each([
        ['getScale', 'category'],
        ['getScale', 'linear'],
        ['getElement', 'line'],
        ['getElement', 'point'],
        ['getPlugin', 'title'],
        ['getPlugin', 'legend'],
        ['getPlugin', 'tooltip'],
    ])('registers %s(%s) itself', (lookup, id) => {
        expect(() => Chart.registry[lookup](id)).not.toThrow();
    });
});
