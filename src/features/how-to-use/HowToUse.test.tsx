import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import HowToUse from './HowToUse';

function renderPage() {
  return render(
    <MemoryRouter>
      <HowToUse />
    </MemoryRouter>
  );
}

describe('HowToUse page — canonical shell (fix #1)', () => {
  it('renders through PageShell/PageTitle on the flat panel surface', () => {
    const { container } = renderPage();
    expect(screen.getByRole('heading', { level: 1, name: 'How to Use Polystats' })).toBeInTheDocument();
    expect(container.querySelector('.pt-page')).not.toBeNull();
    expect(container.querySelector('.pt-panel')).not.toBeNull();
  });

  it('drops the old gradients, drop shadows and rounded corners', () => {
    const { container } = renderPage();
    const html = container.innerHTML;
    expect(html).not.toMatch(/bg-gradient/);
    expect(html).not.toMatch(/drop-shadow/);
    expect(html).not.toMatch(/rounded-(?!none)/);
    expect(html).not.toMatch(/\bshadow-(?!none)/);
  });

  it('replaces emoji headings with icon headings', () => {
    const { container } = renderPage();
    expect(container.textContent).not.toContain('🔒');
    expect(container.textContent).not.toContain('⚠️');
    // The two former emoji headings now render as plain text next to a lucide icon.
    expect(screen.getByText('Privacy & Security')).toBeInTheDocument();
    expect(screen.getByText('Beta Notice')).toBeInTheDocument();
  });
});
