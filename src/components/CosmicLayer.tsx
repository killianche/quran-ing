import { useEffect, useState } from 'react';
import { Aurora } from './Aurora';
import {
  auroraPaletteById, onAuroraPaletteChange, readAuroraPalette,
  AURORA_SCENE, AURORA2_SCENE,
} from '../lib/cosmic';

export function CosmicLayer({ variant = 'aurora' }:
  { variant?: 'aurora' | 'aurora2' | 'cosmos' }) {
  if (variant === 'cosmos') return <div className="orbit-sky" aria-hidden="true" />;
  return <AuroraBackdrop variant={variant} />;
}

function AuroraBackdrop({ variant }: {variant: 'aurora' | 'aurora2'}) {
  const second = variant === 'aurora2';
  // Цвет сияния теперь выбирает человек; тема задаёт только направление
  // (рамка против лучей) и яркость, см. AURORA_SCENE.
  const [paletteId, setPaletteId] = useState(() => readAuroraPalette(variant));
  useEffect(() => setPaletteId(readAuroraPalette(variant)), [variant]);
  useEffect(() => onAuroraPaletteChange(() => setPaletteId(readAuroraPalette(variant))), [variant]);

  const palette = auroraPaletteById(paletteId);
  const scene = second ? AURORA2_SCENE : AURORA_SCENE;

  // Проецируем палитру сияния на CSS-переменную караоке-подсветки,
  // чтобы активное слово загоралось тем же цветом, что и небо.
  // Правило в index.css падает на нейтральное свечение, когда
  // переменной нет (светлая и тёмная темы), так что «расстилизация»
  // происходит сама собой при размонтировании слоя.
  useEffect(() => {
    document.documentElement.style.setProperty(
      '--ayah-word-shadow',
      palette.wordShadow,
    );
    return () => {
      document.documentElement.style.removeProperty('--ayah-word-shadow');
    };
  }, [palette]);

  return (
    <div
      aria-hidden="true"
      style={{
        position: 'fixed',
        inset: 0,
        // Первая Аврора — именно свет на стекле поверх интерфейса.
        // Вторая остаётся под контентом и не меняет прежний характер.
        zIndex: second ? 0 : 900,
        pointerEvents: 'none',
        isolation: 'isolate',
        contain: 'paint',
        transform: 'translateZ(0)',
        willChange: 'transform',
        // Нельзя поднимать непрозрачную чёрную канву вместе со светом:
        // она закрыла бы интерфейс. Чёрный фон первой темы уже задаёт
        // --canvas, здесь поверх остаются только прозрачные градиенты.
        background: second ? '#000' : 'transparent',
      }}
    >
      <Aurora
        brightness={scene.auroraBrightness}
        direction={scene.auroraDirection}
        palette={palette}
      />
    </div>
  );
}
