import { createPinia } from 'pinia';
import { createApp } from 'vue';
import App from './App.vue';
import { applyTheme, savedTheme } from './lib/theme';
import './styles/main.css';

// Before mounting, so the first paint is already in the chosen theme.
applyTheme(savedTheme());

createApp(App).use(createPinia()).mount('#app');
