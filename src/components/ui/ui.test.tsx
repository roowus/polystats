import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { Badge } from './badge';
import { Chip, SortButton } from './chip';
import { Panel } from './panel';
import { StatTile } from './stat-tile';
import { SectionHeader } from './section-header';
import { TextField } from './text-field';
import { MedalBadge } from './medal-badge';
import { Spinner } from './spinner';
import { ErrorNote } from './error-note';
import { Freshness } from './freshness';
import { Skeleton } from './skeleton';
import { Separator } from './separator';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from './table';
import { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider } from './tooltip';

describe('Badge', () => {
  it('renders its children with the default variant', () => {
    render(<Badge>verified</Badge>);
    const el = screen.getByText('verified');
    expect(el).toHaveAttribute('data-slot', 'badge');
    expect(el.className).toContain('bg-[#1a2450]');
  });

  it('switches to the outline variant', () => {
    render(<Badge variant="outline">draft</Badge>);
    expect(screen.getByText('draft').className).toContain('bg-transparent');
  });
});

describe('Chip', () => {
  it('fires onClick and reflects the active state', async () => {
    const onClick = vi.fn();
    const { rerender } = render(<Chip onClick={onClick}>All</Chip>);
    const btn = screen.getByRole('button', { name: 'All' });
    expect(btn).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(btn);
    expect(onClick).toHaveBeenCalledOnce();

    rerender(<Chip active onClick={onClick}>All</Chip>);
    expect(screen.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'All' }).className).toContain('bg-[#1a2450]');
  });
});

describe('SortButton', () => {
  it('reflects the active state', () => {
    render(<SortButton active>Time</SortButton>);
    expect(screen.getByRole('button', { name: 'Time' }).className).toContain('bg-[#1a2450]');
  });
});

describe('Panel / StatTile / SectionHeader', () => {
  it('Panel uses the flat panel class', () => {
    render(<Panel>body</Panel>);
    expect(screen.getByText('body').className).toContain('pt-panel');
  });

  it('StatTile renders label, value and hint', () => {
    render(<StatTile label="Runs" value="42" hint="all time" />);
    expect(screen.getByText('Runs')).toBeInTheDocument();
    expect(screen.getByText('42')).toBeInTheDocument();
    expect(screen.getByText('all time')).toBeInTheDocument();
  });

  it('SectionHeader renders its title', () => {
    render(<SectionHeader>Track</SectionHeader>);
    expect(screen.getByText('Track')).toHaveAttribute('data-slot', 'section-header');
  });
});

describe('TextField', () => {
  it('reports typed input through onChange', async () => {
    const onChange = vi.fn();
    render(<TextField value="" onChange={onChange} placeholder="search" />);
    await userEvent.type(screen.getByPlaceholderText('search'), 'a');
    expect(onChange).toHaveBeenCalledWith('a');
  });
});

describe('MedalBadge', () => {
  it('renders the label with an inline tint', () => {
    render(<MedalBadge icon="🥇" label="Gold" color="#d9b878" />);
    const el = screen.getByTitle('Gold');
    expect(el).toHaveAttribute('data-slot', 'medal-badge');
    expect(el).toHaveStyle({ color: '#d9b878' });
  });
});

describe('Spinner', () => {
  it('announces itself as a status', () => {
    render(<Spinner />);
    expect(screen.getByRole('status')).toHaveAttribute('aria-label', 'Loading');
  });
});

describe('ErrorNote', () => {
  it('renders as an alert', () => {
    render(<ErrorNote>boom</ErrorNote>);
    expect(screen.getByRole('alert')).toHaveTextContent('boom');
  });
});

describe('Freshness', () => {
  it('renders a formatted timestamp', () => {
    render(<Freshness date="2026-10-13T21:20:42.638Z" />);
    expect(screen.getByText(/^Data as of /)).toBeInTheDocument();
  });

  it('renders nothing for an unparseable date', () => {
    const { container } = render(<Freshness date="garbage" />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('Skeleton / Separator', () => {
  it('Skeleton is a hidden placeholder', () => {
    render(<Skeleton data-testid="sk" />);
    expect(screen.getByTestId('sk')).toHaveAttribute('aria-hidden');
  });

  it('Separator defaults to horizontal', () => {
    render(<Separator data-testid="sep" />);
    const sep = screen.getByTestId('sep');
    expect(sep).toHaveAttribute('data-orientation', 'horizontal');
    expect(sep.className).toContain('h-px');
  });

  it('Separator honours the vertical orientation', () => {
    render(<Separator orientation="vertical" data-testid="sep" />);
    expect(screen.getByTestId('sep').className).toContain('w-px');
  });
});

describe('Table', () => {
  it('renders a square, tabular-num data table', () => {
    render(
      <Table data-testid="table">
        <TableHeader>
          <TableRow>
            <TableHead>Rank</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow>
            <TableCell>1</TableCell>
          </TableRow>
        </TableBody>
      </Table>
    );
    expect(screen.getByTestId('table')).toHaveAttribute('data-slot', 'table');
    expect(screen.getByText('Rank')).toHaveAttribute('data-slot', 'table-head');
    expect(screen.getByText('1').className).toContain('tabular-nums');
  });
});

describe('Tooltip', () => {
  it('shows its content when open', () => {
    render(
      <TooltipProvider>
        <Tooltip defaultOpen>
          <TooltipTrigger>?</TooltipTrigger>
          <TooltipContent data-testid="tip">hint</TooltipContent>
        </Tooltip>
      </TooltipProvider>
    );
    expect(screen.getByTestId('tip')).toHaveTextContent('hint');
    expect(screen.getByTestId('tip').className).toContain('bg-[#102052]');
  });
});
