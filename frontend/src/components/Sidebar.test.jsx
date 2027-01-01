import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import Sidebar from './Sidebar';
import { useAuth } from '../auth';
import NavigationContext from '../context/NavigationContext';
import { API_ENDPOINTS, apiRequest } from '../config/api';

const renderSidebar = (activePage = 'dashboard') =>
    render(
        <NavigationContext.Provider value={{ activePage, setActivePage: vi.fn() }}>
            <Sidebar isCollapsed={false} onToggleCollapse={vi.fn()} />
        </NavigationContext.Provider>
    );

vi.mock('../auth', () => ({
    useAuth: vi.fn(),
    UserButton: () => <div>User Button</div>,
}));

vi.mock('../context/DarkModeContext', () => ({
    useDarkMode: () => ({
        isDarkMode: false,
        toggleDarkMode: vi.fn(),
    }),
}));

vi.mock('../config/api', () => ({
    API_ENDPOINTS: {
        MARKETMIND_AI_CHATS: '/marketmind-ai/chats',
        MARKETMIND_AI_CHAT_DELETE: vi.fn((chatId) => `/marketmind-ai/chats/${chatId}`),
        NOTIFICATIONS_TRIGGERED: vi.fn((all = false) =>
            all ? '/notifications/triggered?all=true' : '/notifications/triggered'
        ),
    },
    apiRequest: vi.fn(),
}));

describe('Sidebar alert badge polling', () => {
    beforeEach(() => {
        useAuth.mockReturnValue({ mode: 'clerk' });
        API_ENDPOINTS.NOTIFICATIONS_TRIGGERED.mockImplementation((all = false) =>
            all ? '/notifications/triggered?all=true' : '/notifications/triggered'
        );
        API_ENDPOINTS.MARKETMIND_AI_CHAT_DELETE.mockImplementation((chatId) => `/marketmind-ai/chats/${chatId}`);
        apiRequest.mockImplementation(() => {
            return Promise.resolve([]);
        });
    });

    afterEach(() => {
        vi.clearAllMocks();
    });

    test('checks triggered alerts with the non-destructive all=true query', async () => {
        renderSidebar('dashboard');

        await waitFor(() => {
            expect(API_ENDPOINTS.NOTIFICATIONS_TRIGGERED).toHaveBeenCalledWith(true);
        });
        expect(apiRequest).toHaveBeenCalledWith('/notifications/triggered?all=true');
        expect(apiRequest).toHaveBeenCalledWith('/marketmind-ai/chats');
    });

    test('local forecasts do not depend on SQL chat history, which loads on entering AI', async () => {
        useAuth.mockReturnValue({ mode: 'local' });
        const { rerender } = renderSidebar('predictions');
        expect(apiRequest).toHaveBeenCalledWith('/notifications/triggered?all=true');
        expect(apiRequest).not.toHaveBeenCalledWith('/marketmind-ai/chats');
        rerender(
            <NavigationContext.Provider value={{ activePage: 'marketmindAI', setActivePage: vi.fn() }}>
                <Sidebar isCollapsed={false} onToggleCollapse={vi.fn()} />
            </NavigationContext.Provider>
        );
        await waitFor(() => expect(apiRequest).toHaveBeenCalledWith('/marketmind-ai/chats'));
    });

    test('renders the workflow-first navigation groups', async () => {
        renderSidebar('dashboard');

        await waitFor(() => {
            expect(screen.getByText('Research')).toBeInTheDocument();
        });

        expect(screen.getByText('Home')).toBeInTheDocument();
        expect(screen.getAllByText('Portfolio').length).toBeGreaterThan(0);
        expect(screen.getByText('Markets')).toBeInTheDocument();
        expect(screen.getAllByText('Macro').length).toBeGreaterThan(0);
        expect(screen.getByText('Prediction Markets')).toBeInTheDocument();
        expect(screen.getAllByText('Learn').length).toBeGreaterThan(0);
    });

    test('deletes a recent MarketMindAI chat from the sidebar via trash icon', async () => {
        let chats = [{ id: 'chat-1', title: 'Analyze AAPL', attachedTicker: 'AAPL' }];
        apiRequest.mockImplementation((url, options = {}) => {
            if (url === '/notifications/triggered?all=true') {
                return Promise.resolve([]);
            }
            if (url === '/marketmind-ai/chats' && !options.method) {
                return Promise.resolve(chats);
            }
            if (url === '/marketmind-ai/chats/chat-1' && options.method === 'DELETE') {
                chats = [];
                return Promise.resolve({ deleted: true, chatId: 'chat-1' });
            }
            throw new Error(`Unhandled url ${url}`);
        });

        renderSidebar('marketmindAI');

        expect(await screen.findByText(/Analyze AAPL/i)).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: /Delete chat Analyze AAPL/i }));

        await waitFor(() => {
            expect(API_ENDPOINTS.MARKETMIND_AI_CHAT_DELETE).toHaveBeenCalledWith('chat-1');
        });
        expect(apiRequest).toHaveBeenCalledWith('/marketmind-ai/chats/chat-1', { method: 'DELETE' });
        await waitFor(() => {
            expect(screen.queryByText(/Analyze AAPL/i)).not.toBeInTheDocument();
        });
    });
});
