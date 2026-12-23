/**
 * batch: a small WebGL2 sprite batch. Every sprite is one instance of a quad; all sprites that
 * share a texture and a blend mode go out in one draw call, so a full screen of characters and
 * particles is a handful of calls.
 *
 *   const batch = new SpriteBatch(canvas);
 *   const tex = batch.texture(atlasCanvas);
 *   batch.begin(w, h);
 *   batch.sprite(tex, atlas.star, x, y, w, h, rotation, r, g, b, a);
 *   batch.add = true;                 // additive (glow) from here on
 *   batch.end();
 *
 * Colours are 0..1 and multiply the texture. Textures are premultiplied. After a lost context
 * call `restore()`: it builds everything again and uploads every texture from its source.
 */

export interface Frame {
  /** Pixels in the texture. */
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Texture {
  source: HTMLCanvasElement;
  handle: WebGLTexture;
}

const FLOATS = 13; // x y w h rot | u v uw vh | r g b a
const VERT = `#version 300 es
layout(location=0) in vec4 aBox;
layout(location=1) in float aRot;
layout(location=2) in vec4 aUv;
layout(location=3) in vec4 aColor;
uniform vec2 uView;
out vec2 vUv;
out vec4 vColor;
void main() {
  vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  vec2 p = (q - 0.5) * aBox.zw;
  float c = cos(aRot), s = sin(aRot);
  p = vec2(p.x * c - p.y * s, p.x * s + p.y * c) + aBox.xy;
  gl_Position = vec4(p.x / uView.x * 2.0 - 1.0, 1.0 - p.y / uView.y * 2.0, 0.0, 1.0);
  vUv = aUv.xy + q * aUv.zw;
  vColor = vec4(aColor.rgb * aColor.a, aColor.a);
}`;
const FRAG = `#version 300 es
precision mediump float;
uniform sampler2D uTex;
in vec2 vUv;
in vec4 vColor;
out vec4 o;
void main() { o = texture(uTex, vUv) * vColor; }`;

export class SpriteBatch {
  /** Draw calls and sprites of the last frame. */
  readonly stats = { calls: 0, sprites: 0 };
  readonly gl: WebGL2RenderingContext;
  private readonly data: Float32Array;
  private readonly textures: Texture[] = [];
  private readonly max: number;
  private program!: WebGLProgram;
  private vao!: WebGLVertexArrayObject;
  private vbo!: WebGLBuffer;
  private uView!: WebGLUniformLocation | null;
  private n = 0;
  private cur: Texture | null = null;
  private additive = false;
  private calls = 0;
  private sprites = 0;

  constructor(canvas: HTMLCanvasElement, max = 2048) {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('WebGL2 is not available');
    this.gl = gl;
    this.max = max;
    this.data = new Float32Array(max * FLOATS);
    this.build();
  }

  /** A texture painted from a canvas (use Repaints.paintedCanvas for the source). */
  texture(source: HTMLCanvasElement): Texture {
    const t: Texture = { source, handle: this.gl.createTexture() };
    this.textures.push(t);
    this.upload(t);
    return t;
  }

  /** Copy the source canvas to the GPU again. */
  upload(t: Texture): void {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, t.handle);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, t.source);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  restore(): void {
    this.build();
    for (const t of this.textures) {
      t.handle = this.gl.createTexture();
      this.upload(t);
    }
  }

  /** `w` x `h`: the size of the view in the units sprites are given in. */
  begin(w: number, h: number): void {
    const gl = this.gl;
    this.calls = this.sprites = this.n = 0;
    this.cur = null;
    this.additive = false;
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.useProgram(this.program);
    gl.bindVertexArray(this.vao);
    gl.uniform2f(this.uView, w, h);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  get add(): boolean {
    return this.additive;
  }
  /** Additive blending for glow. */
  set add(on: boolean) {
    if (on === this.additive) return;
    this.flush();
    this.additive = on;
    this.gl.blendFunc(this.gl.ONE, on ? this.gl.ONE : this.gl.ONE_MINUS_SRC_ALPHA);
  }

  /** Centre (x, y), size, rotation in radians, colour. */
  sprite(t: Texture, f: Frame, x: number, y: number, w: number, h: number, rot = 0, r = 1, g = 1, b = 1, a = 1): void {
    if (t !== this.cur || this.n === this.max) {
      this.flush();
      this.cur = t;
    }
    const d = this.data;
    const W = t.source.width;
    const H = t.source.height;
    let i = this.n++ * FLOATS;
    d[i++] = x;
    d[i++] = y;
    d[i++] = w;
    d[i++] = h;
    d[i++] = rot;
    d[i++] = f.x / W;
    d[i++] = f.y / H;
    d[i++] = f.w / W;
    d[i++] = f.h / H;
    d[i++] = r;
    d[i++] = g;
    d[i++] = b;
    d[i] = a;
  }

  end(): void {
    this.flush();
    this.stats.calls = this.calls;
    this.stats.sprites = this.sprites;
  }

  private flush(): void {
    if (!this.n || !this.cur) return;
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.cur.handle);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    // a fresh store each time: never waits for a buffer the GPU still reads
    gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.STREAM_DRAW);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data, 0, this.n * FLOATS);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.n);
    this.calls++;
    this.sprites += this.n;
    this.n = 0;
  }

  private build(): void {
    const gl = this.gl;
    const compile = (type: number, src: string): WebGLShader => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return s;
    };
    const p = (this.program = gl.createProgram());
    gl.attachShader(p, compile(gl.VERTEX_SHADER, VERT));
    gl.attachShader(p, compile(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`sprite shader: ${gl.getProgramInfoLog(p)}`);
    this.uView = gl.getUniformLocation(p, 'uView');
    this.vao = gl.createVertexArray();
    this.vbo = gl.createBuffer();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    const sizes = [4, 1, 4, 4];
    let off = 0;
    sizes.forEach((n, i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, n, gl.FLOAT, false, FLOATS * 4, off * 4);
      gl.vertexAttribDivisor(i, 1);
      off += n;
    });
  }
}
