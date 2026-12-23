import { createRoot } from 'react-dom/client';
import { App } from './App';
import { init } from './bench/store';
import './styles.css';

init();
createRoot(document.getElementById('root')!).render(<App />);
