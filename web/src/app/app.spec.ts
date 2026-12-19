import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { App } from './app';
import { DEMO_USERS } from './core/session';

describe('App', () => {
  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideZonelessChangeDetection(), provideRouter([])],
    }).compileComponents();
  });

  it('muestra el nombre de la aplicación y el selector de usuarios de prueba', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    expect(el.querySelector('.topbar__brand')?.textContent).toContain('Mesa de Solicitudes');
    expect(el.querySelectorAll('[data-testid="user-select"] option')).toHaveSize(DEMO_USERS.length);
  });
});
