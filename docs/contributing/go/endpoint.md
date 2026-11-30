# Endpoint

This guide outlines the recommended approach for designing endpoints, with a focus on entity relationships, RESTful structure, and examples from the codebase.

## How do we design an endpoint?

### Understand the core entities and their relationships

Start with understanding the core entities and their relationships. For example:

- **Organization**: an organization can have multiple users

### Structure Endpoints RESTfully

Endpoints should reflect the resource hierarchy and follow RESTful conventions. Use clear, **pluralized resource names** and versioning. For example:

- `POST /v1/organizations` — Create an organization
- `GET /v1/organizations/:id` — Get an organization by id
- `DELETE /v1/organizations/:id` — Delete an organization by id
- `PUT /v1/organizations/:id` — Update an organization by id
- `GET /v1/organizations/:id/users` — Get all users in an organization
- `GET /v1/organizations/me/users` — Get all users in my organization

Think in terms of resource navigation in a file system. For example, to find your organization, you would navigate to the root of the file system and then to the `organizations` directory. To find a user in an organization, you would navigate to the `organizations` directory and then to the `id` directory.

```bash
v1/
├── organizations/
│   └── 123/
│       └── users/
```

`me` endpoints are special. They are used to determine the actual id via some auth/external mechanism. For `me` endpoints, think of the `me` directory being symlinked to your organization directory. For example, if you are a part of the organization `123`, the `me` directory will be symlinked to `/v1/organizations/123`:

```bash
v1/
├── organizations/
│   └── me/ -> symlink to /v1/organizations/123
│       └── users/
│   └── 123/
│       └── users/
```

> 💡 **Note**: There are various ways to structure endpoints. Some prefer to use singular resource names instead of `me`. Others prefer to use singular resource names for all endpoints. We have, however, chosen to standardize our endpoints in the manner described above.

## Error code conventions

Use the structured errors described in [Errors](errors.md) for endpoint failures. Handlers should pass errors to `render.Error` instead of constructing an error response or selecting an HTTP status code themselves.

### Error response

`render.Error` writes an `application/json` response with a top-level `status` of `"error"` and an `error` object containing:

- `type`: the broad error category defined by the structured errors package, such as `invalid-input` or `not-found`
- `code`: the specific, machine-readable error code
- `message`: the human-readable summary of the failure
- `errors`: additional details, each with its own `message` and `suggestions`; this is an empty array when there are no details
- `suggestions`: error-wide suggestions for the client; this is an empty array when there are no suggestions
- `url`: an optional link to error documentation, omitted when empty
- `retry`: optional retry metadata, omitted when no retry delay is set

Clients should use `error.code` for programmatic handling rather than parsing `error.message`.

### HTTP status codes

`render.Error` derives the HTTP status code from the error type:

| Error type | HTTP status |
| --- | --- |
| `TypeInvalidInput` | `400 Bad Request` |
| `TypeUnauthenticated` | `401 Unauthorized` |
| `TypeForbidden` | `403 Forbidden` |
| `TypeNotFound` | `404 Not Found` |
| `TypeAlreadyExists` | `409 Conflict` |
| `TypeTooManyRequests` | `429 Too Many Requests` |
| `TypeLicenseUnavailable` | `451 Unavailable For Legal Reasons` |
| `TypeCanceled` | `499 Client Closed Connection` (non-standard) |
| `TypeInternal`, `TypeFatal`, or any other type | `500 Internal Server Error` |
| `TypeUnsupported` | `501 Not Implemented` |
| `TypeTimeout` | `504 Gateway Timeout` |

### Error codes

Error codes are lowercase strings, not numeric values. They provide a more granular category within an error type and must match `^[a-z_]+$`. Use an existing specific code when one is available, or declare a new one with `errors.MustNewCode`:

```go
var CodeThingNotFound = errors.MustNewCode("thing_not_found")
```

Prefer specific codes over the catch-all codes in [pkg/errors/code.go](/pkg/errors/code.go).

### Example

A `TypeNotFound` error with the `thing_not_found` code produces a `404 Not Found` response:

```json
{
  "status": "error",
  "error": {
    "type": "not-found",
    "code": "thing_not_found",
    "message": "thing not found",
    "errors": [],
    "suggestions": []
  }
}
```

## What should I remember?

- Use clear, **plural resource names**
- Use `me` endpoints for determining the actual id via some auth mechanism

> 💡 **Note**: When in doubt, diagram the relationships and walk through the user flows as if navigating a file system. This will help you design endpoints that are both logical and user-friendly.
