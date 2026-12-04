import { AuthManager } from './auth-manager.js';
import { DataStore } from './data-store.js';
import { UIController } from './ui-controller.js';

const auth = new AuthManager();
const store = new DataStore();
const ui = new UIController(store, auth);

auth.subscribe((authState) => ui.onAuthUpdate(authState));
store.subscribe((dataState) => ui.onStoreUpdate(dataState));

auth.init();
store.init();