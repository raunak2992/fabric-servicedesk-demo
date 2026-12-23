import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryBookingService } from '@/services/booking/memory';
import { BookingApp } from './BookingApp';

// jsdom has no WebGL, which is also the case the list view exists for.
vi.mock('@/scene/office-scene', () => ({ OfficeScene: class { constructor() { throw new Error('no WebGL'); } } }));

const chooseDesk = async (index: number) => {
  fireEvent.click(await screen.findByRole('button', { name: /Workshop floor/ }));
  fireEvent.click(await screen.findByRole('button', { name: 'Show as a list' }));
  const list = await screen.findByLabelText('Spaces on level 5');
  fireEvent.click((await within(list).findAllByRole('button', { name: /^S\d\d$/ }))[index]!);
};

describe('booking without the 3D view', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    Object.defineProperty(document, 'fonts', { configurable: true, value: { load: async () => [] } });
  });

  it('books a desk, switches to another, then cancels', async () => {
    render(<BookingApp service={new MemoryBookingService()} />);
    await screen.findByText(/people in/);
    await chooseDesk(0);
    fireEvent.click(await screen.findByRole('button', { name: /^Book S/ }));
    expect(await screen.findByText('You’re in!')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /show the whole building/ }));
    await chooseDesk(1);
    fireEvent.click(await screen.findByRole('button', { name: /^Switch to S/ }));
    expect(await screen.findByText('You’re in!')).toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: 'My bookings (1)' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel booking' }));
    await waitFor(() => expect(screen.getByText(/Nothing booked yet/)).toBeInTheDocument());
  });

  it('says so when bookings cannot be loaded', async () => {
    const service = new MemoryBookingService();
    service.day = async () => { throw new Error('offline'); };
    render(<BookingApp service={service} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be loaded');
  });
});
