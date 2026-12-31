import { initLayout } from './common.js';
import { mountCarList } from './carlist.js';

initLayout();

// 예전 법인렌트 주소(/long.html#corp)는 신차장기렌트 견적으로
if (location.hash === '#corp') location.replace('/newcar.html');

mountCarList({ kind: 'used', root: '#cars' });
