export class ParticleSystem {
  constructor(stageWidth, stageHeight, textures) {
    this.container = new PIXI.Container();
    this.bgContainer = new PIXI.Container();
    this.fxContainer = new PIXI.Container();
    this.container.addChild(this.bgContainer);
    this.container.addChild(this.fxContainer);

    this.textures = textures; // { spark, shard, glow }
    this.particles = [];
    this.flashes = [];
    this.floatingTexts = [];
    this.stars = [];
    this.stageWidth = stageWidth;
    this.stageHeight = stageHeight;

    this.initStars();
  }

  initStars() {
    for (let i = 0; i < 28; i++) {
      const s = new PIXI.Sprite(this.textures.glow);
      s.anchor.set(0.5);
      s.x = Math.random() * this.stageWidth;
      s.y = Math.random() * this.stageHeight;
      const scale = 0.08 + Math.random() * 0.18;
      s.scale.set(scale);
      s.alpha = 0.12 + Math.random() * 0.25;
      s.tint = i % 2 === 0 ? 0x00e6ff : 0xc850ff;
      s.blendMode = 'add';
      this.bgContainer.addChild(s);
      this.stars.push({
        sprite: s,
        vy: 12 + Math.random() * 24,
        phase: Math.random() * Math.PI * 2
      });
    }
  }

  spawnParticle({ x, y, vx, vy, gravity = 320, life = 0.6, scale = 0.4, endScale = 0.05, tint = 0xffffff, spin = 0, tex = 'spark' }) {
    const sprite = new PIXI.Sprite(this.textures[tex] || this.textures.spark);
    sprite.anchor.set(0.5);
    sprite.x = x;
    sprite.y = y;
    sprite.scale.set(scale);
    sprite.tint = tint;
    sprite.blendMode = 'add';
    sprite.rotation = Math.random() * Math.PI * 2;
    this.fxContainer.addChild(sprite);

    this.particles.push({
      sprite,
      vx,
      vy,
      gravity,
      life,
      maxLife: life,
      startScale: scale,
      endScale,
      spin
    });
  }

  emitLineClear(rowCenterY, boardWidth, isTetris = false) {
    const count = isTetris ? 56 : 28;
    const palette = isTetris
      ? [0x00e6ff, 0xffd200, 0xff3c8a, 0xbe3cff, 0xffffff]
      : [0x00e6ff, 0x40ffaa, 0xffffff];

    // Flash bar across the cleared row
    const bar = new PIXI.Graphics();
    bar.rect(0, rowCenterY - 12, boardWidth, 24);
    bar.fill({ color: isTetris ? 0xffd200 : 0x00e6ff, alpha: 0.9 });
    bar.blendMode = 'add';
    this.fxContainer.addChild(bar);
    this.flashes.push({ sprite: bar, life: 0.28, maxLife: 0.28 });

    for (let i = 0; i < count; i++) {
      const x = Math.random() * boardWidth;
      const y = rowCenterY + (Math.random() - 0.5) * 14;
      const angle = (Math.random() - 0.5) * Math.PI * 1.4 - Math.PI / 2;
      const speed = 90 + Math.random() * (isTetris ? 280 : 190);
      const tint = palette[i % palette.length];
      const tex = i % 3 === 0 ? 'shard' : i % 3 === 1 ? 'spark' : 'glow';

      this.spawnParticle({
        x,
        y,
        vx: Math.cos(angle) * speed + (Math.random() - 0.5) * 80,
        vy: Math.sin(angle) * speed,
        gravity: 340,
        life: 0.45 + Math.random() * 0.4,
        scale: tex === 'glow' ? 0.55 : 0.36 + Math.random() * 0.25,
        endScale: 0.02,
        tint,
        spin: (Math.random() - 0.5) * 12,
        tex
      });
    }
  }

  emitHardDrop(cells, cellSize, tint) {
    for (const [cx, cy] of cells) {
      const px = (cx + 0.5) * cellSize;
      const py = (cy + 0.5) * cellSize;

      // Impact sparks
      for (let i = 0; i < 4; i++) {
        this.spawnParticle({
          x: px + (Math.random() - 0.5) * cellSize * 0.6,
          y: py + cellSize * 0.3,
          vx: (Math.random() - 0.5) * 140,
          vy: -40 - Math.random() * 110,
          gravity: 280,
          life: 0.28 + Math.random() * 0.18,
          scale: 0.26,
          endScale: 0.02,
          tint,
          spin: (Math.random() - 0.5) * 8,
          tex: i % 2 === 0 ? 'spark' : 'glow'
        });
      }
    }
  }

  emitLockBurst(cells, cellSize, tint) {
    for (const [cx, cy] of cells) {
      const px = (cx + 0.5) * cellSize;
      const py = (cy + 0.5) * cellSize;
      this.spawnParticle({
        x: px,
        y: py,
        vx: (Math.random() - 0.5) * 60,
        vy: -25 - Math.random() * 40,
        gravity: 120,
        life: 0.3,
        scale: 0.32,
        endScale: 0.04,
        tint,
        tex: 'glow'
      });
    }
  }

  emitExplosion(cells, cellSize) {
    const palette = [0xff3755, 0xff8c19, 0xffd200, 0xffffff];
    for (const [cx, cy] of cells) {
      const px = (cx + 0.5) * cellSize;
      const py = (cy + 0.5) * cellSize;
      for (let i = 0; i < 6; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 80 + Math.random() * 200;
        const tex = i % 3 === 0 ? 'shard' : i % 3 === 1 ? 'spark' : 'glow';
        this.spawnParticle({
          x: px,
          y: py,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 40,
          gravity: 260,
          life: 0.45 + Math.random() * 0.3,
          scale: tex === 'glow' ? 0.65 : 0.42,
          endScale: 0.03,
          tint: palette[i % palette.length],
          spin: (Math.random() - 0.5) * 14,
          tex
        });
      }
    }
  }

  emitFloatingText(x, y, message, color = 0x00e6ff) {
    const txt = new PIXI.Text({
      text: message,
      style: {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: 22,
        fontWeight: '900',
        fill: color,
        stroke: { color: 0x050814, width: 4 },
        dropShadow: { color, blur: 8, distance: 0, alpha: 0.7 }
      }
    });
    txt.anchor.set(0.5);
    txt.x = x;
    txt.y = y;
    this.fxContainer.addChild(txt);
    this.floatingTexts.push({ sprite: txt, life: 0.9, maxLife: 0.9 });
  }

  update(dt) {
    // Ambient stars
    for (const s of this.stars) {
      s.sprite.y += s.vy * dt;
      s.phase += dt * 2.2;
      s.sprite.alpha = 0.12 + 0.14 * Math.sin(s.phase);
      if (s.sprite.y > this.stageHeight + 16) {
        s.sprite.y = -16;
        s.sprite.x = Math.random() * this.stageWidth;
      }
    }

    // Active particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.fxContainer.removeChild(p.sprite);
        p.sprite.destroy();
        this.particles.splice(i, 1);
        continue;
      }
      const t = 1 - p.life / p.maxLife;
      p.vy += p.gravity * dt;
      p.sprite.x += p.vx * dt;
      p.sprite.y += p.vy * dt;
      p.sprite.rotation += p.spin * dt;
      p.sprite.alpha = 1 - t * t;
      const sc = p.startScale + (p.endScale - p.startScale) * t;
      p.sprite.scale.set(sc);
    }

    // Row flashes
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const f = this.flashes[i];
      f.life -= dt;
      if (f.life <= 0) {
        this.fxContainer.removeChild(f.sprite);
        f.sprite.destroy();
        this.flashes.splice(i, 1);
        continue;
      }
      f.sprite.alpha = f.life / f.maxLife;
    }

    // Floating score texts
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.life -= dt;
      if (ft.life <= 0) {
        this.fxContainer.removeChild(ft.sprite);
        ft.sprite.destroy();
        this.floatingTexts.splice(i, 1);
        continue;
      }
      const t = 1 - ft.life / ft.maxLife;
      ft.sprite.y -= 42 * dt;
      ft.sprite.alpha = t < 0.7 ? 1 : 1 - (t - 0.7) / 0.3;
      const pop = t < 0.15 ? 0.8 + (t / 0.15) * 0.35 : 1.15 - t * 0.15;
      ft.sprite.scale.set(pop);
    }
  }
}
