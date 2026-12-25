import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { Agent, type Dispatcher } from 'undici';
import { loopbackDestinationsAllowed } from '../config/env.js';
import { HttpError } from '../middleware/errors.js';

export interface ValidatedDestination {
  url: URL;
  addresses: string[];
}

const mappedV4 = (ip: string): string | null => {
  const m = /^(?:::ffff:)(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  return m?.[1] ?? null;
};

function blockedIpv4(ip: string): boolean {
  const octets = ip.split('.').map(Number);

  if (octets.length !== 4 || octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255))
    return true;

  const [a = 255, b = 255, c = 255] = octets;

  return ( a === 0 || a === 10 || (a === 100 && b >= 64 && b <= 127) || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && (b === 0 || b === 168)) || (a === 192 && b === 88 && c === 99) || (a === 198 && (b === 18 || b === 19 || b === 51)) || (a === 203 && b === 0 && c === 113) || a >= 224 );
}

function blockedIpv6(ip: string): boolean {
  const raw = ip.toLowerCase().split('%')[0] ?? '';
  const mapped = mappedV4(raw);

  if (mapped) 
    return blockedIpv4(mapped);

  if (isIP(raw) !== 6) 
    return true;

  return ( raw === '::' || raw === '::1' || raw.startsWith('fc') || raw.startsWith('fd') || raw.startsWith('fe8') || raw.startsWith('fe9') || raw.startsWith('fea') || raw.startsWith('feb') || raw.startsWith('ff') || raw.startsWith('2001:db8:') || raw.startsWith('2001:20:') || raw.startsWith('2001:0000:') || raw.startsWith('64:ff9b:') );
}

export function isPublicAddress(ip: string): boolean {
  return isIP(ip) === 4 ? !blockedIpv4(ip) : !blockedIpv6(ip);
}

export async function validateDestination(raw: string, resolver: typeof lookup = lookup, allowLoopback = loopbackDestinationsAllowed): Promise<ValidatedDestination> {
  let url: URL;
  try {
    url = new URL(raw);
  }
  catch {
    throw new HttpError(400, 'Destination URL is invalid');
  }

  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password)
    throw new HttpError(400, 'Destination must be an HTTP(S) URL without credentials');

  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');

  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local'))
    throw new HttpError(400, 'Local destinations are not allowed');

  let addresses: string[];

  try {
    addresses = isIP(host) ? [host] : (await resolver(host, { all: true, verbatim: true })).map((a) => a.address);
  }
  catch {
    throw new HttpError(400, 'Destination hostname could not be resolved');
  }

  if (!addresses.length || addresses.some( (ip) => !isPublicAddress(ip) && !(allowLoopback && (ip === '127.0.0.1' || ip === '::1')), ))
    throw new HttpError(400, 'Destination resolves to a non-public address');

  return { url, addresses };
}

export function pinnedAgent(destination: ValidatedDestination): Dispatcher {
  let addressIndex = 0;

  return new Agent({
    connect: {
      lookup: (_hostname, options, callback) => {
        const address = destination.addresses[addressIndex++ % destination.addresses.length];

        if (!address) {
          callback(new Error('Validated destination address is unavailable'), '', 0);
          return;
        }

        const family = isIP(address);

        if (options.all) 
          callback(null, [{ address, family }]);
        else 
          callback(null, address, family);
      },
    },
  });
}