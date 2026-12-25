import { TestBed } from '@angular/core/testing';

import type { PantryItem } from '../../core/pantry/pantry.models';
import { PantryRow } from './pantry-row';

describe('PantryRow', () => {
  function render(quantity: number, expiresAt?: string) {
    const item: PantryItem = {
      id: 'i1',
      product: { id: 'p1', name: 'Leche entera', unit: 'L', category: 'Nevera' },
      quantity, parLevel: 2, expiresAt, version: 1,
    };
    const fixture = TestBed.createComponent(PantryRow);
    fixture.componentRef.setInput('item', item);
    fixture.componentRef.setInput('today', new Date(2026, 11, 25));
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return {
      fila: el.querySelector('article') as HTMLElement,
      etiquetas: [...el.querySelectorAll('ui-badge')].map((b) => b.textContent?.trim()),
    };
  }

  it('lo agotado lo dice una etiqueta, y lo que queda no la lleva', () => {
    expect(render(0).etiquetas).toEqual(['Nevera', 'Se acabó']);
    expect(render(1).etiquetas).toEqual(['Nevera']);
  });

  it('agotado manda sobre el vencimiento, que sin unidades no informa de nada', () => {
    const vencido = '2026-12-24';
    const porVencer = '2026-12-26';
    const lejano = '2027-06-13';
    expect(render(1, vencido).etiquetas).toEqual(['Nevera', 'Venció ayer']);
    expect(render(1, porVencer).etiquetas).toEqual(['Nevera', 'Vence mañana']);
    expect(render(1, lejano).fila.textContent).toContain('Vence 13 jun 2027');

    for (const fecha of [vencido, porVencer, lejano]) {
      const { fila, etiquetas } = render(0, fecha);
      expect(etiquetas).toEqual(['Nevera', 'Se acabó']);
      expect(fila.textContent).not.toMatch(/Venc/);
    }
  });

  it('la fila agotada no se atenúa', () => {
    // Con opacidad, la categoría se quedaba en 2,2:1. Los botones apagados del stepper
    // llevan la suya con el prefijo disabled: y no cuentan.
    const { fila } = render(0);
    const clases = [fila, ...fila.querySelectorAll('*')].flatMap((e) => [...e.classList]);
    expect(clases.filter((c) => c.startsWith('opacity-'))).toEqual([]);
  });
});
