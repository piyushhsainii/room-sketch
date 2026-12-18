import { readFileSync } from 'node:fs';
import { getAssetCatalog } from '@/lib/assets/catalog';
import assets from '@/components/workspace/lib/timberline.json';
import { getFurnitureFootprintFor } from '@/components/workspace/lib/furniture-constants';
import { FURNITURE_CATALOG, FURNITURE_MODELS } from '@/components/workspace/mesh/furniture-model-registry';
import { projectFloorPlanToSceneJSON, sceneJSONToFloorPlanState } from '@/lib/workspace/floorPlanConvertor';
import { applyOperations, emptyDocument } from '../document';
import { getCatalogItem } from '../catalog-search';

test.each(Object.entries(assets))('%s: actual Blender geometry, gallery thumb, MCP placement, and saved plan agree', (id, asset) => {
  const model = FURNITURE_MODELS[id]!;
  const buffer = readFileSync('public' + model.url);
  expect(buffer.subarray(0,4).toString()).toBe('glTF');
  expect(buffer.length).toBeLessThan(320_000);
  const doc=JSON.parse(buffer.toString('utf8',20,20+buffer.readUInt32LE(12)));
  expect(doc.asset.generator).toContain('Blender');
  expect(doc.meshes).toHaveLength(1);
  const positions = doc.meshes[0].primitives.map((p: {attributes:{POSITION:number}}) => doc.accessors[p.attributes.POSITION]) as {max:number[];min:number[]}[];
  for (const [axis, size] of [asset.width,asset.height,asset.depth].entries()) {
    expect(Math.min(...positions.map(a=>a.min[axis]))).toBeCloseTo(axis===1 ? 0 : -size/2, 3);
    expect(Math.max(...positions.map(a=>a.max[axis]))).toBeCloseTo(axis===1 ? size : size/2, 3);
  }
  expect(readFileSync('public'+model.previewUrl).toString('ascii',8,12)).toBe('WEBP');
  expect(FURNITURE_CATALOG.filter(x=>x.type===id)).toHaveLength(1);
  expect(getAssetCatalog().find(x=>x.id==='furniture:'+id)).toMatchObject({name:asset.label,modelUrl:model.url,image:model.previewUrl});
  expect(getCatalogItem(id,'furniture',true)).toMatchObject({dimensions:{w:asset.width,d:asset.depth,h:asset.height}});
  const source=emptyDocument(), floor_id=source.projectFloorPlan.floors[0].id;
  const {document}=applyOperations(source,[{op:'place_furniture',floor_id,ref:'new',asset_id:id,x:2,z:2,rotation:90}]);
  const f=sceneJSONToFloorPlanState(projectFloorPlanToSceneJSON(document.projectFloorPlan,document.sceneConfig)).fp.furniture[0];
  expect(f).toMatchObject({type:id,rotation:Math.PI/2,heightOffset:asset.lift});
  expect(getFurnitureFootprintFor(f)).toEqual({w:asset.width,d:asset.depth});
});

test('the banquette has a back behind the sitting surface in the exported mesh, not just in metadata',()=>{
  const buf=readFileSync('public'+FURNITURE_MODELS.timberline_booth!.url);
  const jsonLength=buf.readUInt32LE(12),doc=JSON.parse(buf.toString('utf8',20,20+jsonLength));
  const base=20+jsonLength+8;
  let backCount=0, frontSeatCount=0;
  for(const p of doc.meshes[0].primitives){
    if(doc.materials[p.material].name!=='upholstery')continue;
    const acc=doc.accessors[p.attributes.POSITION],view=doc.bufferViews[acc.bufferView];
    expect(acc.componentType).toBe(5126);
    for(let i=0;i<acc.count;i++){
      const offset=base+(view.byteOffset??0)+(acc.byteOffset??0)+i*(view.byteStride??12);
      const y=buf.readFloatLE(offset+4),z=buf.readFloatLE(offset+8);
      if(y>.8){backCount++;expect(z).toBeGreaterThan(.08);}
      if(y>.32 && y<.53 && z<-.20)frontSeatCount++;
    }
  }
  expect(backCount).toBeGreaterThan(10);expect(frontSeatCount).toBeGreaterThan(10);
  expect(getCatalogItem('timberline_booth','furniture',true)).toMatchObject({facing_at_zero:'-Z/north',supports_face_toward:true,tintable_parts:['upholstery']});
  expect(getCatalogItem('timberline_pendant','furniture',true)).toMatchObject({placement_rules:['ceiling']});
  expect(getCatalogItem('timberline_espresso','furniture',true)).toMatchObject({placement_rules:['on_surface']});
});


test('the Timberline booth faces its table in the saved scene without altering the opposite sling chair', () => {
  const source = emptyDocument();
  const floor_id = source.projectFloorPlan.floors[0].id;
  const { document } = applyOperations(source, [
    { op:'place_furniture', floor_id, ref:'booth', asset_id:'timberline_booth', x:5,z:2, face_toward:{x:3.9,z:2} },
    { op:'place_furniture', floor_id, ref:'table', asset_id:'studio_dining_oval', x:3.9,z:2, rotation:90 },
    { op:'place_furniture', floor_id, ref:'chair', asset_id:'studio_chair_sling', x:2.7,z:2, rotation:90 },
  ]);
  const [booth, ,chair] = sceneJSONToFloorPlanState(projectFloorPlanToSceneJSON(document.projectFloorPlan, document.sceneConfig)).fp.furniture;
  expect(booth.rotation).toBeCloseTo(3 * Math.PI / 2);
  expect(chair.rotation).toBeCloseTo(Math.PI / 2);
});
