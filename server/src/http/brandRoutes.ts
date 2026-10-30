// REST doors of the brand kit (services/brand.ts), the same service the MCP tools use. The REST API acts as the owner.
// GET reads the kit; PATCH changes it (fields replace, null removes, palette / fonts / logo / captions merge key by key);
// PUT replaces the whole kit; DELETE removes it. A change emits {type: "brand", id, brand} on /api/events.
import type { FastifyRequest } from 'fastify';
import type { Studio } from '../services/studio.js';
import { getBrandKit, setBrandKit, type SetBrandRequest } from '../services/brand.js';
import { OWNER_ACTOR } from '../services/scope.js';
import { idParams } from './schemas.js';
import type { Def, Handler } from './routes.js';

const P = (req: FastifyRequest) => req.params as Record<string, string>;
const B = (req: FastifyRequest) => (req.body ?? {}) as SetBrandRequest;
const colour = { type: ['string', 'null'], description: '#RRGGBB' };
const font = { type: ['string', 'null'], description: 'a catalogue ref ("Montserrat:800", GET /api/fonts) or user:<name>' };
const asset = { type: ['string', 'null'], description: "a file name of the project's assets" };
const kitBody = {
  type: 'object',
  additionalProperties: true,
  properties: {
    name: { type: ['string', 'null'] },
    palette: { type: ['object', 'null'], properties: { primary: colour, secondary: colour, accent: colour, background: colour, text: colour } },
    fonts: { type: ['object', 'null'], properties: { display: font, ui: font } },
    logo: { type: ['object', 'null'], properties: { asset, light: asset, dark: asset, placement: { type: ['string', 'null'] } } },
    tone: { type: ['array', 'null'], items: { type: 'string' } },
    banned: { type: ['array', 'null'], items: { type: 'string' } },
    captions: { type: ['object', 'null'], properties: { preset: { type: ['string', 'null'] }, font, accent: colour } },
    handle: { type: ['string', 'null'] },
    cta: { type: ['string', 'null'] },
    keyword: { type: ['string', 'null'] },
    language: { type: ['string', 'null'] },
  },
};

export function registerBrandRoutes(def: (d: Def, h: Handler) => unknown, studio: Studio): void {
  def(
    { method: 'GET', url: '/api/projects/:id/brand', summary: "The project's brand kit, its contrast warnings and the palette scenes get from it (get_brand_kit)", tags: ['brand'], operationId: 'getBrandKit', params: idParams },
    (req) => getBrandKit(studio, OWNER_ACTOR, P(req).id!),
  );
  def(
    {
      method: 'PATCH',
      url: '/api/projects/:id/brand',
      summary: 'Change the brand kit: fields replace, null removes; palette / fonts / logo / captions merge key by key (set_brand_kit)',
      description: '400 lists every problem (colours, fonts of the catalogue or of the project, logo files of the project assets, captions preset); nothing is saved.',
      tags: ['brand'],
      operationId: 'setBrandKit',
      params: idParams,
      body: kitBody,
    },
    (req) => setBrandKit(studio, OWNER_ACTOR, P(req).id!, B(req)),
  );
  def(
    { method: 'PUT', url: '/api/projects/:id/brand', summary: 'Replace the whole brand kit (set_brand_kit replace: true)', tags: ['brand'], operationId: 'replaceBrandKit', params: idParams, body: kitBody },
    (req) => setBrandKit(studio, OWNER_ACTOR, P(req).id!, { ...B(req), replace: true }),
  );
  def(
    { method: 'DELETE', url: '/api/projects/:id/brand', summary: 'Delete the brand kit (set_brand_kit clear: true)', tags: ['brand'], operationId: 'deleteBrandKit', params: idParams },
    (req) => setBrandKit(studio, OWNER_ACTOR, P(req).id!, { clear: true }),
  );
}
