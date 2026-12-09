import { boot } from '../core/boot';
import '../styles/main.css';
import { mountHero } from '../components/hero';

boot();
mountHero(document.querySelector<HTMLElement>('.hero')!);
