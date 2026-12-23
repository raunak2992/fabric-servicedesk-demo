import { BookingApp } from './booking/BookingApp';
import { RayfinBookingService } from './services/booking/rayfin';

const service = new RayfinBookingService();

function App() {
  return <BookingApp service={service} />;
}

export default App;
