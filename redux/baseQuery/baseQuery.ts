import { FetchBaseQueryArgs } from "@reduxjs/toolkit/dist/query/fetchBaseQuery";
import { fetchBaseQuery } from "@reduxjs/toolkit/query";


interface BaseQueryProps {
  fetchBaseQueryArgs?: FetchBaseQueryArgs | undefined;
}

const addTokenToRequest = async (headers: any, { getState }: any) => {
//   const session: any = await getSession();
//   console.log(session);
//   if (session?.user?.token) {
//     console.log(session?.user?.token);
//     headers.set("Authorization", `Bearer ${session.user.token}`);
//   }
  const dbToken = process.env.NEXT_PUBLIC_DB_TOKEN;
  if (dbToken) {
    headers.set("x-db-token", dbToken);
  }
  return headers;
};

const inititBaseQuery = ({ fetchBaseQueryArgs }: BaseQueryProps) => {
  return fetchBaseQuery({
    baseUrl: String(process.env.NEXT_PUBLIC_API_URL || "").trim().replace(/\/+$/, ""),
    prepareHeaders: (headers, api: any) => {
      return addTokenToRequest(headers, api);
    },
    ...fetchBaseQueryArgs,
  });
};

export default inititBaseQuery;
