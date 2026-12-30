// A local, video-independent renderer for packed InstantNuRec PA-front scenes.
// Camera coordinates use the OpenCV convention (right, down, forward).
import { Matrix4, Quaternion, Vector3 } from 'three'

const vertex = `#version 300 es
precision highp float;
layout(location=0) in vec3 center;
layout(location=1) in vec3 radii;
layout(location=2) in vec4 qbytes;
layout(location=3) in vec4 rgba;
layout(location=4) in vec2 source;
layout(location=5) in float distanceZ;
uniform float frame;
uniform float sourceFocal;
uniform vec3 lower,extent,eye;
uniform mat3 worldToEye;
uniform vec2 focal,size;
uniform vec2 principal;
out vec4 color;
out vec2 uv;
void main(){
  vec3 p=worldToEye*(center*extent+lower-eye);
  gl_Position=vec4(2.,2.,2.,1.);
  if(p.z<.65 || abs(p.x)>p.z*.92 || abs(p.y)>p.z*.7)return;
  float layer=source.y;
  float delta=abs(source.x-frame);
  // Blend adjacent observations of the same place. The preceding view
  // supplies the road revealed below the current capture's hood line.
  float width=layer==3. ? (source.x<frame?.92:.54) : .455;
  float support=exp(-.5*delta*delta/(width*width));
  // Dynamic points have no motion vectors in a static PA-front export.
  // Use a short exposure transition to suppress duplicate vehicles.
  if(layer==4.)support=1.-smoothstep(.465,.535,abs(source.x-frame+.068));
  if(support<.006)return;
  float confidence=min(.998,rgba.a*1.57*support);
  vec2 proj=p.xy/p.z;
  vec2 pixel=proj*focal+principal;
  if(any(greaterThan(abs(pixel-.5*size),.5*size+vec2(84.))))return;
  vec4 q=normalize(qbytes*2.-1.);
  float w=q.x,x=q.y,y=q.z,z=q.w;
  mat3 rot=mat3(
   1.-2.*(y*y+z*z),2.*(x*y+w*z),2.*(x*z-w*y),
   2.*(x*y-w*z),1.-2.*(x*x+z*z),2.*(y*z+w*x),
   2.*(x*z+w*y),2.*(y*z-w*x),1.-2.*(x*x+y*y));
  vec3 sigma=exp2(20.*radii-20.);
  mat3 R=worldToEye*rot;
  // Project the full anisotropic covariance with the pinhole Jacobian.
  vec3 u=(vec3(1.,0.,-proj.x)*R)*sigma*(focal.x/p.z);
  vec3 v=(vec3(0.,1.,-proj.y)*R)*sigma*(focal.y/p.z);
  float magnify=exp2(distanceZ*9.)/p.z;
  float filterWidth=clamp(focal.x/sourceFocal*(layer==3.?.62:.53)*magnify,.72,4.8);
  float kernel=filterWidth*filterWidth;
  float a=dot(u,u)+kernel,b=dot(u,v),c=dot(v,v)+kernel;
  // Cholesky factor. A and B span the covariance ellipse in pixels.
  float l=sqrt(a);
  vec2 A=vec2(l,b/l),B=vec2(0.,sqrt(max(.01,c-b*b/a)));
  uv=(vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.)*2.86;
  float cap=clamp(1.5*filterWidth,1.5,7.);
  A*=min(1.,cap/length(A));
  B*=min(1.,cap/length(B));
  pixel+=A*uv.x+B*uv.y;
  gl_Position=vec4((pixel/size*2.-1.)*vec2(1.,-1.),0.,1.);
  color=vec4(rgba.rgb,confidence);
}`
const fragment = `#version 300 es
precision highp float;
in vec4 color;
in vec2 uv;
out vec4 pixel;
void main(){
 float r=dot(uv,uv);
 if(r>8.17)discard;
 vec3 balanced=max(vec3(0.),(color.rgb*vec3(1.11,1.045,1.01)-.045)*1.2);
 pixel=vec4(balanced,min(.997,color.a*exp(-.5*r)));
}`
export function makeProgram(gl, vs, fs) {
  const program = gl.createProgram()
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vs],
    [gl.FRAGMENT_SHADER, fs],
  ]) {
    const s = gl.createShader(type)
    gl.shaderSource(s, source)
    gl.compileShader(s)
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s))
    gl.attachShader(program, s)
    gl.deleteShader(s)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program))
  return program
}

export async function gaussianDrive(canvas, path) {
  const [meta, body] = await Promise.all(
    ['scene.json', 'scene.bin'].map(async (file) => {
      const r = await fetch(path + '/' + file)
      if (!r.ok) throw Error('Reconstruction unavailable')
      return file.endsWith('json') ? r.json() : r.arrayBuffer()
    }),
  )
  if (meta.format !== 'byway.splats.v2' || body.byteLength !== 20 * meta.count)
    throw Error('Invalid Gaussian scene')
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    preserveDrawingBuffer: true,
  })
  if (!gl) throw Error('WebGL 2 required')
  // Clear the uncovered sky using two scalar color measurements from
  // the model's sky segmentation. No background textures or video frames.
  const skyProgram = makeProgram(
    gl,
    `#version 300 es
 out float height;
 void main(){
   vec2 corner=vec2(gl_VertexID==1?2.:0., gl_VertexID==2?2.:0.);
   gl_Position=vec4(2.*corner-1.,0.,1.);
   height=corner.y;
 }`,
    `#version 300 es
 precision highp float;
 in float height;
 uniform vec3 horizon,zenith;
 out vec4 pixel;
 void main(){
   vec3 sky=mix(horizon,zenith,smoothstep(.42,1.,height));
   pixel=vec4((sky*vec3(1.11,1.045,1.01)-.045)*1.2,1.);
 }`,
  )
  gl.useProgram(skyProgram)
  gl.uniform3fv(gl.getUniformLocation(skyProgram, 'zenith'), meta.skyColors?.[0] ?? meta.sky)
  gl.uniform3fv(gl.getUniformLocation(skyProgram, 'horizon'), meta.skyColors?.[1] ?? meta.sky)
  const program = makeProgram(gl, vertex, fragment)
  gl.useProgram(program)
  const buffer = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  gl.bufferData(gl.ARRAY_BUFFER, body, gl.STATIC_DRAW)
  for (const [i, n, type, offset] of [
    [0, 3, gl.UNSIGNED_SHORT, 0],
    [1, 3, gl.UNSIGNED_BYTE, 6],
    [2, 4, gl.UNSIGNED_BYTE, 9],
    [3, 4, gl.UNSIGNED_BYTE, 13],
    [4, 2, gl.UNSIGNED_BYTE, 17],
    [5, 1, gl.UNSIGNED_BYTE, 19],
  ]) {
    gl.enableVertexAttribArray(i)
    gl.vertexAttribPointer(i, n, type, i !== 4, 20, offset)
    gl.vertexAttribDivisor(i, 1)
  }
  gl.enable(gl.BLEND)
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)

  const uniform = (n) => gl.getUniformLocation(program, n)
  const frameLoc = uniform('frame'),
    eyeLoc = uniform('eye'),
    viewLoc = uniform('worldToEye'),
    focal = uniform('focal')
  gl.uniform3fv(uniform('lower'), meta.min)
  gl.uniform3fv(uniform('extent'), meta.extent)
  gl.uniform1f(uniform('sourceFocal'), (meta.modelWidth * meta.fx) / meta.width)
  const size = uniform('size'),
    principal = uniform('principal')
  const poses = meta.poses.map((rows) => {
    const m = new Matrix4().set(...rows.flat())
    return {
      eye: new Vector3().setFromMatrixPosition(m),
      rot: new Quaternion().setFromRotationMatrix(m),
    }
  })
  const eye = new Vector3(),
    rot = new Quaternion(),
    matrix = new Matrix4()
  const temp = new Vector3(),
    yaw = new Quaternion(),
    Y = new Vector3(0, 1, 0)
  function draw(t, x = 0, y = 0, pan = 0, zoom = 1.15) {
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.useProgram(skyProgram)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    gl.useProgram(program)
    const f = Math.max(0, Math.min(1, t)) * (poses.length - 1)
    const i = Math.min(Math.floor(f), poses.length - 2),
      a = poses[i],
      b = poses[i + 1]
    rot.slerpQuaternions(a.rot, b.rot, f - i)
    eye.lerpVectors(a.eye, b.eye, f - i).add(temp.set(x, y, 0).applyQuaternion(rot))
    rot.multiply(yaw.setFromAxisAngle(Y, pan)).invert()
    const m = matrix.makeRotationFromQuaternion(rot).elements
    gl.uniform3f(eyeLoc, eye.x, eye.y, eye.z)
    gl.uniformMatrix3fv(viewLoc, false, [m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10]])
    // Shift the crop above the hood in the calibrated source image. Keep
    // enough margin at the minimum zoom to avoid sampling beyond it.
    const scale =
      Math.max(canvas.width / meta.width, canvas.height / meta.height) * Math.max(1.3, zoom * 1.142)
    gl.uniform2f(size, canvas.width, canvas.height)
    gl.uniform1f(frameLoc, f)
    gl.uniform2f(
      principal,
      canvas.width * 0.5,
      canvas.height * 0.5 + scale * (meta.cy - meta.height * 0.408),
    )
    gl.uniform2f(focal, scale * meta.fx, scale * meta.fy)

    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, meta.count)
  }
  return {
    draw,
    meta,
    dispose() {
      gl.deleteBuffer(buffer)
      gl.deleteProgram(skyProgram)
      gl.deleteProgram(program)
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    },
  }
}
