import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';

import {
  Chip,
  TextField,
  usePrefersReducedMotion,
} from '@/components/ui-system';
import { Panel, StatTile } from '@/components/shell';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Separator } from '@/components/ui/separator';
import { SectionHeader } from '@/components/ui/section-header';
import { ErrorNote } from '@/components/ui/error-note';
import { Table, TableHead, TableBody, TableRow, TableCell } from '@/components/ui/table';

/** docs/DESIGN.md §1: square corners, flat surfaces. `rounded-none` is an
 *  explicit square, so it is allowed; any other radius is not. */
const CORNER_RADIUS = /rounded-(?!none)/;
const DROP_SHADOW = /\bshadow-(?!none)/;

function assertSquareAndFlat(el: HTMLElement) {
  expect(el.className).not.toMatch(CORNER_RADIUS);
  expect(el.className).not.toMatch(DROP_SHADOW);
}

describe('design contract — square and flat (DESIGN §1)', () => {
  it('canonical primitives render square and flat', () => {
    render(
      <>
        <Chip active>All</Chip>
        <Panel>panel-body</Panel>
        <StatTile label="Runs" value="42" />
      </>
    );

    assertSquareAndFlat(screen.getByRole('button', { name: 'All' }));
    assertSquareAndFlat(screen.getByText('panel-body').closest('.pt-panel') as HTMLElement);
    assertSquareAndFlat(screen.getByText('Runs').closest('.pt-panel') as HTMLElement);
  });

  it('the new shadcn layer renders square and flat', () => {
    render(
      <>
        <Badge>verified</Badge>
        <Skeleton data-testid="skeleton" />
        <Separator data-testid="separator" />
        <SectionHeader>Track</SectionHeader>
        <ErrorNote>boom</ErrorNote>
      </>
    );

    assertSquareAndFlat(screen.getByText('verified'));
    assertSquareAndFlat(screen.getByTestId('skeleton'));
    assertSquareAndFlat(screen.getByTestId('separator'));
    assertSquareAndFlat(screen.getByText('Track'));
    assertSquareAndFlat(screen.getByText('boom'));
  });

  it('table primitives render square and flat', () => {
    render(
      <Table data-testid="table">
        <TableHead>
          <TableRow>
            <TableCell>head</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          <TableRow>
            <TableCell>cell</TableCell>
          </TableRow>
        </TableBody>
      </Table>
    );

    assertSquareAndFlat(screen.getByTestId('table'));
    assertSquareAndFlat(screen.getByText('cell').closest('td') as HTMLElement);
  });

  it('deprecated shadcn primitives were stripped to match', () => {
    render(
      <>
        <Button>Go</Button>
        <Card data-testid="card">card</Card>
        <Input data-testid="input" placeholder="type" />
      </>
    );

    assertSquareAndFlat(screen.getByRole('button', { name: 'Go' }));
    assertSquareAndFlat(screen.getByTestId('card'));
    assertSquareAndFlat(screen.getByTestId('input'));
  });
});

describe('design contract — focus and placeholder contrast (DESIGN §2/§7)', () => {
  it('Button keeps a visible focus indicator (never a bare outline-none)', () => {
    render(<Button>Go</Button>);
    expect(screen.getByRole('button', { name: 'Go' }).className).toContain(
      'focus-visible:outline-2'
    );
  });

  it('Chip keeps a visible focus indicator', () => {
    render(<Chip>All</Chip>);
    expect(screen.getByRole('button', { name: 'All' }).className).toContain(
      'focus-visible:outline-2'
    );
  });

  it('Input placeholder uses the AA placeholder token, not the old #6f6f92', () => {
    render(<Input data-testid="input" />);
    const className = screen.getByTestId('input').className;
    expect(className).toContain('placeholder:text-[#9a9ab8]');
    expect(className).not.toContain('#6f6f92');
  });

  it('TextField uses the shared .pt-input class', () => {
    render(<TextField value="" onChange={() => {}} placeholder="search" />);
    expect(screen.getByPlaceholderText('search').className).toContain('pt-input');
  });
});

describe('design contract — palette tokens (DESIGN §2)', () => {
  it('Panel is the flat panel shade', () => {
    render(<Panel>body</Panel>);
    expect(screen.getByText('body').className).toContain('pt-panel');
  });

  it('active Chip fills with the accent shade', () => {
    render(<Chip active>All</Chip>);
    expect(screen.getByRole('button', { name: 'All' }).className).toContain('bg-[#1a2450]');
  });
});

describe('design contract — reduced motion (DESIGN §6)', () => {
  it('exports a boolean hook pages can gate framer-motion on', () => {
    expect(typeof usePrefersReducedMotion).toBe('function');
  });
});
