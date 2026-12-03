// SPDX-License-Identifier: AGPL-3.0-only
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  AdminRouter,
  Link,
  NavLink,
  Navigate,
  adminHref,
  isNavLinkActive,
  parseAdminParams,
  resolveAdminPath,
  stripBase,
  useBlocker,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from '@admin/lib/router';

const BASE = '/webmail/en/admin';

function Where() {
  const location = useLocation();
  const params = useParams();
  return (
    <div>
      <span data-testid="path">{location.pathname}</span>
      <span data-testid="search">{location.search}</span>
      <span data-testid="section">{params.section ?? ''}</span>
      <span data-testid="splat">{params['*'] ?? ''}</span>
    </div>
  );
}

function renderAt(url: string, ui: React.ReactNode, base = BASE) {
  window.history.replaceState(null, '', url);
  return render(<AdminRouter base={base}>{ui}</AdminRouter>);
}

beforeEach(() => {
  window.history.replaceState(null, '', '/');
});
afterEach(() => cleanup());

describe('path helpers', () => {
  it('strips and adds the base', () => {
    expect(stripBase('/webmail/en/admin/Management/principals', BASE)).toBe('/Management/principals');
    expect(stripBase('/webmail/en/admin', BASE)).toBe('/');
    expect(stripBase('/webmail/en/admin/', BASE)).toBe('/');
    expect(stripBase('/webmail/en/mail', BASE)).toBeNull();
    expect(stripBase('/webmail/en/administrator', BASE)).toBeNull();
    expect(adminHref('/Management/principals', { pathname: '/', search: '' }, BASE)).toBe(`${BASE}/Management/principals`);
    expect(adminHref('/', { pathname: '/x', search: '' }, BASE)).toBe(`${BASE}/`);
    expect(adminHref('/a?b=1#c', { pathname: '/', search: '' }, '/admin/en')).toBe('/admin/en/a?b=1#c');
  });

  it('resolves relative paths like react-router', () => {
    const from = { pathname: '/Management/principals', search: '?page=2' };
    expect(resolveAdminPath('new', from)).toBe('/Management/principals/new');
    expect(resolveAdminPath('../domains', from)).toBe('/Management/domains');
    expect(resolveAdminPath('?page=3', from)).toBe('/Management/principals?page=3');
    expect(resolveAdminPath('#top', from)).toBe('/Management/principals?page=2#top');
    expect(resolveAdminPath('/a/./b/../c', from)).toBe('/a/c');
  });

  it('leaves other sites and apps alone', () => {
    expect(adminHref('https://example.org/x', undefined, BASE)).toBe('https://example.org/x');
    expect(adminHref('mailto:a@b.c', undefined, BASE)).toBe('mailto:a@b.c');
  });

  it('parses the /:section/* route', () => {
    expect(parseAdminParams('/')).toEqual({});
    expect(parseAdminParams('/Management')).toEqual({ section: 'Management', '*': '' });
    expect(parseAdminParams('/Management/principals/42')).toEqual({ section: 'Management', '*': 'principals/42' });
    expect(parseAdminParams('/A%20B/x%2Fy')).toEqual({ section: 'A B', '*': 'x/y' });
    expect(parseAdminParams('/%E0%A4%A/x')).toEqual({ section: '%E0%A4%A', '*': 'x' });
  });

  it('matches NavLink targets', () => {
    const at = { pathname: '/Management/principals/42', search: '' };
    expect(isNavLinkActive('/Management/principals', at)).toBe(true);
    expect(isNavLinkActive('/Management/principals', at, { end: true })).toBe(false);
    expect(isNavLinkActive('/management/PRINCIPALS', at)).toBe(true);
    expect(isNavLinkActive('/management/PRINCIPALS', at, { caseSensitive: true })).toBe(false);
    expect(isNavLinkActive('/Management/princ', at)).toBe(false);
    expect(isNavLinkActive('/', at)).toBe(false);
    expect(isNavLinkActive('/', { pathname: '/', search: '' })).toBe(true);
  });
});

describe('hooks and components', () => {
  it('reads location and params below the base', () => {
    renderAt(`${BASE}/Management/principals/7?q=x`, <Where />);
    expect(screen.getByTestId('path').textContent).toBe('/Management/principals/7');
    expect(screen.getByTestId('search').textContent).toBe('?q=x');
    expect(screen.getByTestId('section').textContent).toBe('Management');
    expect(screen.getByTestId('splat').textContent).toBe('principals/7');
  });

  it('navigates with pushState and replaceState', () => {
    let navigate!: ReturnType<typeof useNavigate>;
    function Nav() {
      navigate = useNavigate();
      return <Where />;
    }
    renderAt(`${BASE}/`, <Nav />);
    const before = window.history.length;
    act(() => navigate('/Settings/general'));
    expect(window.location.pathname).toBe(`${BASE}/Settings/general`);
    expect(screen.getByTestId('section').textContent).toBe('Settings');
    expect(window.history.length).toBe(before + 1);
    act(() => navigate('/Settings/other', { replace: true, state: { a: 1 } }));
    expect(window.location.pathname).toBe(`${BASE}/Settings/other`);
    expect(window.history.length).toBe(before + 1);
    expect((window.history.state as Record<string, unknown>).__xsAdmin).toEqual({ a: 1 });
  });

  it('follows Back / Forward (popstate)', () => {
    renderAt(`${BASE}/A/one`, <Where />);
    act(() => {
      window.history.pushState({ __xsAdminIdx: 1 }, '', `${BASE}/B/two`);
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(screen.getByTestId('section').textContent).toBe('B');
  });

  it('Link navigates in place on a plain click and leaves modified clicks to the browser', () => {
    renderAt(`${BASE}/`, (
      <>
        <Link to="/Management/domains">domains</Link>
        <Where />
      </>
    ));
    const link = screen.getByText('domains');
    expect(link.getAttribute('href')).toBe(`${BASE}/Management/domains`);
    const modified = fireEvent.click(link, { ctrlKey: true });
    expect(modified).toBe(true); // not prevented: the browser opens a new tab
    expect(window.location.pathname).toBe(`${BASE}/`);
    act(() => {
      fireEvent.click(link);
    });
    expect(window.location.pathname).toBe(`${BASE}/Management/domains`);
  });

  it('NavLink marks the active link', () => {
    renderAt(`${BASE}/Management/domains/3`, (
      <>
        <NavLink to="/Management/domains" className={({ isActive }) => (isActive ? 'on' : 'off')}>
          d
        </NavLink>
        <NavLink to="/Management/principals">p</NavLink>
      </>
    ));
    expect(screen.getByText('d').className).toBe('on');
    expect(screen.getByText('d').getAttribute('aria-current')).toBe('page');
    expect(screen.getByText('p').getAttribute('aria-current')).toBeNull();
  });

  it('Navigate redirects once after render', () => {
    renderAt(`${BASE}/`, <Navigate to="/Settings" replace />);
    expect(window.location.pathname).toBe(`${BASE}/Settings`);
  });

  it('reads and writes search params', () => {
    let set!: ReturnType<typeof useSearchParams>[1];
    function Q() {
      const [params, setParams] = useSearchParams();
      set = setParams;
      return <span data-testid="q">{params.get('page') ?? ''}</span>;
    }
    renderAt(`${BASE}/List/x?page=2`, <Q />);
    expect(screen.getByTestId('q').textContent).toBe('2');
    act(() => set({ page: '3', tag: ['a', 'b'] }, { replace: true }));
    expect(window.location.search).toBe('?page=3&tag=a&tag=b');
    expect(screen.getByTestId('q').textContent).toBe('3');
    act(() => set((prev) => {
      prev.delete('tag');
      return prev;
    }));
    expect(window.location.search).toBe('?page=3');
    act(() => set(''));
    expect(window.location.search).toBe('');
    expect(window.location.pathname).toBe(`${BASE}/List/x`);
  });

  it('works under a section mount base', () => {
    renderAt('/admin/en/Management/principals', <Where />, '/admin/en');
    expect(screen.getByTestId('section').textContent).toBe('Management');
  });
});

describe('useBlocker', () => {
  function Guarded({ when, onBlocker }: { when: boolean; onBlocker: (b: ReturnType<typeof useBlocker>) => void }) {
    const blocker = useBlocker(() => when);
    onBlocker(blocker);
    return <Where />;
  }

  it('holds navigation until proceed()', () => {
    let blocker!: ReturnType<typeof useBlocker>;
    let navigate!: ReturnType<typeof useNavigate>;
    function Nav() {
      navigate = useNavigate();
      return null;
    }
    renderAt(`${BASE}/Form/edit`, (
      <>
        <Guarded when onBlocker={(b) => (blocker = b)} />
        <Nav />
      </>
    ));
    act(() => navigate('/Other'));
    expect(window.location.pathname).toBe(`${BASE}/Form/edit`);
    expect(blocker.state).toBe('blocked');
    expect(blocker.location?.pathname).toBe('/Other');
    act(() => blocker.proceed?.());
    expect(window.location.pathname).toBe(`${BASE}/Other`);
    expect(blocker.state).toBe('unblocked');
  });

  it('drops the navigation on reset()', () => {
    let blocker!: ReturnType<typeof useBlocker>;
    renderAt(`${BASE}/Form/edit`, (
      <>
        <Guarded when onBlocker={(b) => (blocker = b)} />
        <Link to="/Elsewhere">away</Link>
      </>
    ));
    act(() => {
      fireEvent.click(screen.getByText('away'));
    });
    expect(blocker.state).toBe('blocked');
    act(() => blocker.reset?.());
    expect(blocker.state).toBe('unblocked');
    expect(window.location.pathname).toBe(`${BASE}/Form/edit`);
  });

  it('lets navigation through when the predicate says so', () => {
    let blocker!: ReturnType<typeof useBlocker>;
    renderAt(`${BASE}/Form/edit`, (
      <>
        <Guarded when={false} onBlocker={(b) => (blocker = b)} />
        <Link to="/Elsewhere">away</Link>
      </>
    ));
    act(() => {
      fireEvent.click(screen.getByText('away'));
    });
    expect(blocker.state).toBe('unblocked');
    expect(window.location.pathname).toBe(`${BASE}/Elsewhere`);
  });

  it('holds Back and restores the address', () => {
    let blocker!: ReturnType<typeof useBlocker>;
    window.history.replaceState({ __xsAdminIdx: 0 }, '', `${BASE}/List`);
    window.history.pushState({ __xsAdminIdx: 1 }, '', `${BASE}/Form/edit`);
    render(
      <AdminRouter base={BASE}>
        <Guarded when onBlocker={(b) => (blocker = b)} />
      </AdminRouter>,
    );
    const go = window.history.go;
    const calls: number[] = [];
    window.history.go = (delta?: number) => {
      calls.push(delta ?? 0);
    };
    try {
      act(() => {
        window.history.replaceState({ __xsAdminIdx: 0 }, '', `${BASE}/List`); // the browser went back
        window.dispatchEvent(new PopStateEvent('popstate'));
      });
      expect(calls).toEqual([1]); // undo: forward again
      expect(blocker.state).toBe('blocked');
      act(() => blocker.proceed?.());
      expect(calls).toEqual([1, -1]);
    } finally {
      window.history.go = go;
    }
  });
});
