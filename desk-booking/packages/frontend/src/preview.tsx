import { createRoot } from 'react-dom/client';
import { BookingApp } from './booking/BookingApp';
import { MemoryBookingService } from './services/booking/memory';
import './global.css';

/** Entry for the offline preview (`npm run preview:build`). The Fabric build uses main.tsx. */
createRoot(document.getElementById('root')!).render(
  <BookingApp service={new MemoryBookingService()} notice={<p className="lh-notice">Preview with mock data. Bookings are lost on reload.</p>} />
);
