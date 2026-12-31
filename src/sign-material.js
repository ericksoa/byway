// Share the head-on retroreflection response with native/material.gdshader.
// The tint on the ordinary sheet stays daytime-readable at grazing angles.
export function reflectiveSheet(material) {
  material.name = 'traffic-sign'
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `
     #include <emissivemap_fragment>
     float incidence = max(0.0, dot(normal,normalize(vViewPosition)));
     float rangeFactor = 1.0 - smoothstep(62.0,192.0,length(vViewPosition));
     totalEmissiveRadiance *= 0.38 + 1.36*pow(incidence,7.0)*rangeFactor;
   `,
    )
  }
}
