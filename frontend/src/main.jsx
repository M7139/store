import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { StoreProvider } from './store';
import App from './App';
import './styles.css';

class ErrorBoundary extends React.Component {
  state = { error: null };
  static getDerivedStateFromError(error) { return { error }; }
  render() {
    if (this.state.error) return <main className="container"><div className="empty"><h1>Something interrupted your visit.</h1><p>Please reload the page to try again.</p><button className="button" onClick={() => window.location.reload()}>Reload store</button></div></main>;
    return this.props.children;
  }
}
createRoot(document.getElementById('root')).render(<React.StrictMode><ErrorBoundary><BrowserRouter><StoreProvider><App /></StoreProvider></BrowserRouter></ErrorBoundary></React.StrictMode>);
