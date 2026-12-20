import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import App from '@/App';
import { setDeskServiceForTests } from '@/services/desk';
import { MemoryDeskService } from '@/services/desk/memory';

describe('App', () => {
  beforeEach(() => { window.location.hash = ''; setDeskServiceForTests(new MemoryDeskService({ seedCount: 30 })); });
  afterEach(() => setDeskServiceForTests(undefined));

  it('opens on the SLA desk with the six KPIs', async () => {
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'SLA today' })).toBeVisible();
    for (const l of ['Open', 'At risk', 'Breached, still open', 'SLA met, last 7 days', 'Median resolution, 7d', 'CSAT, 7d']) {
      expect(await screen.findByText(l)).toBeInTheDocument();
    }
    expect(screen.getByText('Synthetic demo data. Not a production system.')).toBeInTheDocument();
  });
});
