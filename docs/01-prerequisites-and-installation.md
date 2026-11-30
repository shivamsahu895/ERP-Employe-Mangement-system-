# 01 – Prerequisites & Installation

## What is this project made of?

Think of the app as three layers that talk to each other:

```
Browser (React)  ──HTTP/JSON──▶  ASP.NET Core API  ──SQL──▶  SQL Server database
 what you see                     the "brain"                  where data is stored
```

You need tools for each layer.

## Tools to install

| Tool | Why | Check it works |
|---|---|---|
| **.NET 6 SDK** | Builds and runs the backend | `dotnet --list-sdks` shows `6.0.x` |
| **Node.js 20+** (includes npm) | Runs the React/Vite frontend | `node --version`, `npm --version` |
| **SQL Server Express** | The database | `sqlcmd -L` lists `...\SQLEXPRESS` |
| **dotnet-ef tool** | Creates database migrations | `dotnet ef --version` shows `6.0.x` |
| **VS Code** (optional) | Code editor | – |
| **SSMS or Azure Data Studio** (optional) | Look at tables visually | – |

### Install commands (Windows, PowerShell)

```powershell
winget install --id Microsoft.DotNet.SDK.6 -e
winget install --id OpenJS.NodeJS.LTS -e
dotnet tool install --global dotnet-ef --version 6.0.36
```

SQL Server Express: download "Express" from Microsoft's SQL Server downloads page and choose the *Basic* install.
Close and reopen your terminal after installing so the new commands are found.

## Where the project's packages came from (already done for you)

Backend (NuGet packages, added with `dotnet add package`):

| Package | Purpose |
|---|---|
| `Microsoft.EntityFrameworkCore.SqlServer` | Talk to SQL Server from C# |
| `Microsoft.EntityFrameworkCore.Design` | Create migrations |
| `Microsoft.AspNetCore.Authentication.JwtBearer` | Validate login tokens |
| `BCrypt.Net-Next` | Hash passwords safely |
| `Swashbuckle.AspNetCore` | Swagger UI (came with the template) |

Frontend (npm packages): `react`, `react-dom`, `react-router-dom` (pages), `axios` (API calls), `tailwindcss` + `@tailwindcss/vite` (styling).

## How the project was created (so you can repeat it)

```powershell
# Backend
dotnet new webapi -n ErpApi -o backend/ErpApi --framework net6.0
cd backend/ErpApi
dotnet add package Microsoft.EntityFrameworkCore.SqlServer --version 6.0.36
dotnet add package Microsoft.EntityFrameworkCore.Design --version 6.0.36
dotnet add package Microsoft.AspNetCore.Authentication.JwtBearer --version 6.0.36
dotnet add package BCrypt.Net-Next --version 4.0.3

# Frontend
npm create vite@latest frontend -- --template react
cd frontend
npm install
npm install react-router-dom axios tailwindcss @tailwindcss/vite
```

> The `--version 6.0.36` part matters: newer package versions need a newer .NET.

## Running the project

Two terminals, one for each side:

```powershell
# Terminal 1 – backend
cd backend/ErpApi
dotnet run --urls http://localhost:5000

# Terminal 2 – frontend
cd frontend
npm install        # only needed the first time
npm run dev
```

- API + Swagger: http://localhost:5000/swagger
- Website: http://localhost:5173
- Login: `admin` / `Admin@123`

Next: [02 – Database setup & connection](02-database-setup-and-connection.md)
