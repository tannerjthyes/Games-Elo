import { DataStore } from './data-store.js';
import { UIController } from './ui-controller.js';

const store = new DataStore();
const ui = new UIController(store);

store.subscribe((state) => ui.onStoreUpdate(state));
store.init();