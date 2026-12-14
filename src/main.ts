import './style.css';
import { mountTextResume } from './views/textResume';

const app = document.querySelector<HTMLElement>('#app');
if (!app) {
  throw new Error('Mount point #app not found');
}

mountTextResume(app);
