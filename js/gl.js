/* gl.js — 极简 WebGL 渲染器：透视相机 + 平面着色盒子 + 贴图四边形
   只为这个 Demo 服务：一个 program，盒子与屏幕共用。 */
(function (global) {
  'use strict';

  const VS = `
  attribute vec3 aPos;
  attribute vec2 aUV;
  attribute vec3 aNrm;
  uniform mat4 uProj;
  uniform mat4 uView;
  uniform mat4 uModel;
  varying vec2 vUV;
  varying vec3 vNrm;
  varying vec3 vWorld;
  void main(){
    vec4 w = uModel * vec4(aPos, 1.0);
    vWorld = w.xyz;
    vNrm = mat3(uModel) * aNrm;
    vUV = aUV;
    gl_Position = uProj * uView * w;
  }`;

  const FS = `
  precision mediump float;
  varying vec2 vUV;
  varying vec3 vNrm;
  varying vec3 vWorld;
  uniform sampler2D uTex;
  uniform float uUseTex;
  uniform vec3 uColor;
  uniform float uEmissive;
  uniform vec3 uLight;
  uniform float uAlpha;
  void main(){
    vec3 n = normalize(vNrm);
    float d = max(dot(n, normalize(uLight)), 0.0);
    float shade = mix(0.30, 1.0, d);
    vec3 col;
    if (uUseTex > 0.5) {
      vec4 t = texture2D(uTex, vUV);
      if (t.a < 0.05) discard;
      col = t.rgb;
      shade = mix(shade, 1.0, uEmissive);
      col *= shade;
      col += t.rgb * 0.18 * uEmissive;      // 屏幕自发光
    } else {
      col = uColor * shade;
    }
    gl_FragColor = vec4(col, uAlpha);
  }`;

  // ---------- 4x4 矩阵（列主序） ----------
  const M4 = {
    ident() { return new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]); },
    perspective(fovy, aspect, near, far) {
      const f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
      return new Float32Array([
        f / aspect, 0, 0, 0,
        0, f, 0, 0,
        0, 0, (far + near) * nf, -1,
        0, 0, 2 * far * near * nf, 0
      ]);
    },
    lookAt(eye, center, up) {
      let zx = eye[0] - center[0], zy = eye[1] - center[1], zz = eye[2] - center[2];
      let l = Math.hypot(zx, zy, zz) || 1; zx /= l; zy /= l; zz /= l;
      let xx = up[1] * zz - up[2] * zy, xy = up[2] * zx - up[0] * zz, xz = up[0] * zy - up[1] * zx;
      l = Math.hypot(xx, xy, xz) || 1; xx /= l; xy /= l; xz /= l;
      const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
      return new Float32Array([
        xx, yx, zx, 0,
        xy, yy, zy, 0,
        xz, yz, zz, 0,
        -(xx * eye[0] + xy * eye[1] + xz * eye[2]),
        -(yx * eye[0] + yy * eye[1] + yz * eye[2]),
        -(zx * eye[0] + zy * eye[1] + zz * eye[2]), 1
      ]);
    },
    // 平移 + 3x3 旋转（列主序数组 9 个）
    fromRotPos(r, p) {
      return new Float32Array([
        r[0], r[1], r[2], 0,
        r[3], r[4], r[5], 0,
        r[6], r[7], r[8], 0,
        p[0], p[1], p[2], 1
      ]);
    }
  };

  // 单位立方体（边长 1，中心原点），带法线
  function cubeGeometry() {
    const pos = [], nrm = [], idx = [];
    const faces = [
      { n: [1,0,0],  v: [[ .5,-.5,-.5],[ .5, .5,-.5],[ .5, .5, .5],[ .5,-.5, .5]] },
      { n: [-1,0,0], v: [[-.5,-.5, .5],[-.5, .5, .5],[-.5, .5,-.5],[-.5,-.5,-.5]] },
      { n: [0,1,0],  v: [[-.5, .5,-.5],[-.5, .5, .5],[ .5, .5, .5],[ .5, .5,-.5]] },
      { n: [0,-1,0], v: [[-.5,-.5, .5],[-.5,-.5,-.5],[ .5,-.5,-.5],[ .5,-.5, .5]] },
      { n: [0,0,1],  v: [[-.5,-.5, .5],[ .5,-.5, .5],[ .5, .5, .5],[-.5, .5, .5]] },
      { n: [0,0,-1], v: [[ .5,-.5,-.5],[-.5,-.5,-.5],[-.5, .5,-.5],[ .5, .5,-.5]] }
    ];
    let base = 0;
    for (const f of faces) {
      for (const v of f.v) { pos.push(v[0], v[1], v[2]); nrm.push(f.n[0], f.n[1], f.n[2]); }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      base += 4;
    }
    return { pos: new Float32Array(pos), nrm: new Float32Array(nrm), idx: new Uint16Array(idx) };
  }

  class Renderer {
    constructor(canvas) {
      this.canvas = canvas;
      const opts = { antialias: true, alpha: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' };
      const gl = canvas.getContext('webgl', opts) || canvas.getContext('experimental-webgl', opts);
      if (!gl) throw new Error('WebGL 不可用');
      this.gl = gl;
      this.scale = 1;
      this.program = this._program(VS, FS);
      gl.useProgram(this.program);
      this.loc = {
        aPos: gl.getAttribLocation(this.program, 'aPos'),
        aUV: gl.getAttribLocation(this.program, 'aUV'),
        aNrm: gl.getAttribLocation(this.program, 'aNrm'),
        uProj: gl.getUniformLocation(this.program, 'uProj'),
        uView: gl.getUniformLocation(this.program, 'uView'),
        uModel: gl.getUniformLocation(this.program, 'uModel'),
        uTex: gl.getUniformLocation(this.program, 'uTex'),
        uUseTex: gl.getUniformLocation(this.program, 'uUseTex'),
        uColor: gl.getUniformLocation(this.program, 'uColor'),
        uEmissive: gl.getUniformLocation(this.program, 'uEmissive'),
        uLight: gl.getUniformLocation(this.program, 'uLight'),
        uAlpha: gl.getUniformLocation(this.program, 'uAlpha')
      };

      this.cube = cubeGeometry();
      this.cubePos = this._buf(this.cube.pos);
      this.cubeNrm = this._buf(this.cube.nrm);
      this.cubeIdx = this._ibuf(this.cube.idx);

      // 四边形动态缓冲
      this.quadPos = gl.createBuffer();
      this.quadUV = gl.createBuffer();
      this.quadNrm = gl.createBuffer();
      this.quadPosData = new Float32Array(18);
      this.quadUVData = new Float32Array(12);
      this.quadNrmData = new Float32Array(18);

      this.texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, this.texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);

      gl.enable(gl.DEPTH_TEST);
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);
      gl.clearColor(0.012, 0.02, 0.035, 1);
    }

    _program(vs, fs) {
      const gl = this.gl;
      const mk = (type, src) => {
        const s = gl.createShader(type);
        gl.shaderSource(s, src); gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
        return s;
      };
      const p = gl.createProgram();
      gl.attachShader(p, mk(gl.VERTEX_SHADER, vs));
      gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs));
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      return p;
    }

    _buf(arr) {
      const gl = this.gl, b = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, arr, gl.DYNAMIC_DRAW);
      return b;
    }
    _ibuf(arr) {
      const gl = this.gl, b = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, arr, gl.STATIC_DRAW);
      return b;
    }

    resize() {
      const dpr = Math.min(global.devicePixelRatio || 1, 2);
      const w = Math.floor(this.canvas.clientWidth * dpr);
      const h = Math.floor(this.canvas.clientHeight * dpr);
      if (this.canvas.width !== w || this.canvas.height !== h) {
        this.canvas.width = w; this.canvas.height = h;
      }
      this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      this.dpr = dpr;
    }

    setAtlas(source, w, h) {
      const gl = this.gl;
      gl.bindTexture(gl.TEXTURE_2D, this.texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
      this.atlasW = w; this.atlasH = h;
    }

    updateAtlasRegion(x, y, w, h, source) {
      const gl = this.gl;
      gl.bindTexture(gl.TEXTURE_2D, this.texture);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, gl.RGBA, gl.UNSIGNED_BYTE, source);
    }

    begin(proj, view) {
      const gl = this.gl;
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.useProgram(this.program);
      gl.uniformMatrix4fv(this.loc.uProj, false, proj);
      gl.uniformMatrix4fv(this.loc.uView, false, view);
      gl.uniform3f(this.loc.uLight, -0.35, 0.85, 0.55);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.texture);
      gl.uniform1i(this.loc.uTex, 0);
    }

    box(rot, pos, size, color, emissive = 0) {
      const gl = this.gl;
      const m = M4.fromRotPos(rot, pos);
      if (size !== 1) {                      // 列主序：缩放旋转部分的三列
        for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) m[c * 4 + r] *= size;
      }
      gl.uniformMatrix4fv(this.loc.uModel, false, m);
      gl.uniform1f(this.loc.uUseTex, 0);
      gl.uniform1f(this.loc.uEmissive, emissive);
      gl.uniform1f(this.loc.uAlpha, 1);
      gl.uniform3f(this.loc.uColor, color[0], color[1], color[2]);

      gl.bindBuffer(gl.ARRAY_BUFFER, this.cubePos);
      gl.enableVertexAttribArray(this.loc.aPos);
      gl.vertexAttribPointer(this.loc.aPos, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.cubeNrm);
      gl.enableVertexAttribArray(this.loc.aNrm);
      gl.vertexAttribPointer(this.loc.aNrm, 3, gl.FLOAT, false, 0, 0);
      gl.disableVertexAttribArray(this.loc.aUV);
      gl.vertexAttrib2f(this.loc.aUV, 0, 0);

      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.cubeIdx);
      gl.drawElements(gl.TRIANGLES, 36, gl.UNSIGNED_SHORT, 0);
    }

    /* corners: 4 个世界坐标 [x,y,z]，按 canvas 的 左上/右上/右下/左下 顺序
       uvs:     4 组 [u,v] 与之对应 */
    quad(corners, uvs, normal, emissive = 1) {
      const gl = this.gl;
      const order = [0, 3, 2, 0, 2, 1];
      for (let i = 0; i < 6; i++) {
        const k = order[i];
        const c = corners[k];
        this.quadPosData[i * 3] = c[0]; this.quadPosData[i * 3 + 1] = c[1]; this.quadPosData[i * 3 + 2] = c[2];
        this.quadNrmData[i * 3] = normal[0]; this.quadNrmData[i * 3 + 1] = normal[1]; this.quadNrmData[i * 3 + 2] = normal[2];
        this.quadUVData[i * 2] = uvs[k][0]; this.quadUVData[i * 2 + 1] = uvs[k][1];
      }
      gl.uniformMatrix4fv(this.loc.uModel, false, M4.ident());
      gl.uniform1f(this.loc.uUseTex, 1);
      gl.uniform1f(this.loc.uEmissive, emissive);
      gl.uniform1f(this.loc.uAlpha, 1);

      gl.bindBuffer(gl.ARRAY_BUFFER, this.quadPos);
      gl.bufferData(gl.ARRAY_BUFFER, this.quadPosData, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(this.loc.aPos);
      gl.vertexAttribPointer(this.loc.aPos, 3, gl.FLOAT, false, 0, 0);

      gl.bindBuffer(gl.ARRAY_BUFFER, this.quadUV);
      gl.bufferData(gl.ARRAY_BUFFER, this.quadUVData, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(this.loc.aUV);
      gl.vertexAttribPointer(this.loc.aUV, 2, gl.FLOAT, false, 0, 0);

      gl.bindBuffer(gl.ARRAY_BUFFER, this.quadNrm);
      gl.bufferData(gl.ARRAY_BUFFER, this.quadNrmData, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(this.loc.aNrm);
      gl.vertexAttribPointer(this.loc.aNrm, 3, gl.FLOAT, false, 0, 0);

      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }
  }

  global.GLX = { Renderer, M4 };
})(window);
