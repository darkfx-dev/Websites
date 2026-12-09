import { boot } from '../core/boot';
import '../styles/main.css';
import { mountHero } from '../components/hero';
import { mountVolume } from '../components/volume';
import { mountSelector } from '../components/selector';
import { mountKeypad } from '../components/keypad';
import { mountCheckout } from '../components/checkout';
import { mountPill } from '../components/pill';

boot();
mountHero(document.querySelector<HTMLElement>('.hero')!);
mountKeypad(document.querySelector<HTMLElement>('.keypad-stage')!);
mountSelector(document.querySelector<HTMLElement>('.selector-stage')!);
mountVolume(document.querySelector<HTMLElement>('.volume-stage')!);
mountCheckout(document.querySelector<HTMLElement>('.checkout-stage')!);
mountPill(document.querySelector<HTMLElement>('.pill-stage')!);
