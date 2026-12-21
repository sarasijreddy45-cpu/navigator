import handleRequest from '../backend/server.cjs';

export default function handler(request, response) {
  // The local suggestion file cannot persist in a Vercel Function.
  return handleRequest(request, response, { allowSuggestions: false });
}
