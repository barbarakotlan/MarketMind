"""Fetch daily history once per provider, preferring adjusted yfinance prices."""
import logging

import pandas as pd
import requests
import yfinance as yf

from config import ALPHA_VANTAGE_API_KEY
from http_policy import timeout


logger = logging.getLogger(__name__)


def fetch_from_alpha_vantage(ticker, outputsize='full'):
    """TIME_SERIES_DAILY returns unadjusted closes."""
    if not ALPHA_VANTAGE_API_KEY:
        return None
    try:
        url = 'https://www.alphavantage.co/query'
        params = {
            'function': 'TIME_SERIES_DAILY',
            'symbol': ticker,
            'apikey': ALPHA_VANTAGE_API_KEY,
            'outputsize': outputsize,
            'datatype': 'json'
        }

        response = requests.get(url, params=params, timeout=timeout(30))
        response.raise_for_status()
        data = response.json()

        if 'Error Message' in data or 'Note' in data:
            logger.warning("Alpha Vantage could not provide historical prices for %s", ticker)
            return None

        # Check for both possible key names
        time_series_key = None
        if 'Time Series (Daily)' in data:
            time_series_key = 'Time Series (Daily)'
        elif 'Time Series (Daily) Adjusted' in data:
            time_series_key = 'Time Series (Daily) Adjusted'

        if time_series_key is None:
            return None

        # Parse the time series data
        time_series = data[time_series_key]

        # Convert to DataFrame
        df = pd.DataFrame.from_dict(time_series, orient='index')
        df.index = pd.to_datetime(df.index)
        df = df.sort_index()

        # Rename columns (Alpha Vantage uses numeric keys)
        df = df.rename(columns={
            '1. open': 'Open',
            '2. high': 'High',
            '3. low': 'Low',
            '4. close': 'Close',
            '5. volume': 'Volume'
        })

        # Convert to numeric
        for col in df.columns:
            df[col] = pd.to_numeric(df[col], errors='coerce')

        return df[['Open', 'High', 'Low', 'Close', 'Volume']]

    except Exception as exc:
        logger.warning("Alpha Vantage request failed for %s (%s)", ticker, type(exc).__name__)
        return None


def fetch_from_yfinance(ticker, period='2y'):
    """Get adjusted daily bars with a single-level column index."""
    try:
        df = yf.download(ticker, period=period, auto_adjust=True, progress=False)

        if df.empty:
            return None

        # Standardize column names
        if isinstance(df.columns, pd.MultiIndex):
            df.columns = [col[0] for col in df.columns]

        df = df[['Open', 'High', 'Low', 'Close', 'Volume']]
        return df

    except Exception as exc:
        logger.warning("yfinance request failed for %s (%s)", ticker, type(exc).__name__)
        return None


def get_stock_data_with_fallback(ticker, min_days=280):
    """Prefer longer histories, retaining short adjusted data for standalone models."""
    adjusted = fetch_from_yfinance(ticker, period="2y")
    if adjusted is not None and len(adjusted) >= min_days:
        return adjusted

    unadjusted = fetch_from_alpha_vantage(ticker, outputsize="full")
    for threshold in (min_days, 120):
        if adjusted is not None and len(adjusted) >= threshold:
            return adjusted
        if unadjusted is not None and len(unadjusted) >= threshold:
            logger.info("Using unadjusted Alpha Vantage prices for %s", ticker)
            return unadjusted
    return adjusted


def validate_and_clean_data(df):
    """Keep genuine moves on the session timeline. Flag outliers for diagnostics."""
    if df is None or df.empty:
        return None
    df = df.loc[~df.index.duplicated(keep="last")].sort_index().copy()
    close = pd.to_numeric(df["Close"], errors="coerce")
    valid = close.gt(0) & close.lt(float("inf"))
    if not valid.fillna(False).iloc[-1]:
        return None
    df["Close"] = close
    df = df.loc[valid].ffill()
    rolling = df["Close"].rolling(window=20, min_periods=2)
    flagged = (df["Close"] - rolling.mean()).abs() > 3 * rolling.std()
    df.attrs["outlier_sessions"] = df.index[flagged].tolist()
    return df


def prepare_data_for_ml(ticker):
    """Clean the selected history. Model-specific minimums are applied at fit time."""
    return validate_and_clean_data(get_stock_data_with_fallback(ticker))
