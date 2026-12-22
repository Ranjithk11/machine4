import { JWT } from "next-auth/jwt";
import { API_ROUTES } from "../routes/apiRoutes";
import { Session, User } from "next-auth";
import { createApi, fetchBaseQuery } from "@reduxjs/toolkit/query/react";
import inititBaseQuery from "../baseQuery/baseQuery";

interface UserLoginPayload {
  phoneNumber: string;
  onBoardingQuestions: any[];
  name: string;
  email: string;
  countryCode?: string;
  isValidated?: boolean;
  location: string;
  skinType?: string;
  skipOtp?: boolean;
}

export const loginUser = async (
  input: string,
  inputType: "phoneNumber" | "email"
) => {
  const dbToken = process.env.NEXT_PUBLIC_DB_TOKEN;
  const response = await fetch(
    `${process.env.NEXT_PUBLIC_API_URL}${API_ROUTES.USER_LOGIN}`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(dbToken ? { "x-db-token": dbToken } : {}),
      },
      body: JSON.stringify({
        input: input,
        inputType: inputType,
      }),
    }
  );
  const data = await response.json();
  return data;
};

export const saveUser = async (payload: UserLoginPayload) => {
  const dbToken = process.env.NEXT_PUBLIC_DB_TOKEN;
  const response = await fetch(
    `${process.env.NEXT_PUBLIC_API_URL}${API_ROUTES.SAVE_USER}`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(dbToken ? { "x-db-token": dbToken } : {}),
      },
      body: JSON.stringify({
        phoneNumber: payload.phoneNumber,
        onBoardingQuestions: payload.onBoardingQuestions,
        name: payload.name,
        email: payload.email,
        countryCode: payload.countryCode,
        isValidated: payload.isValidated,
        location: payload.location,
      }),
    }
  );

  const data = await response.json();
  return data;
};

export const updateToken = (token: JWT, user: User) => {
  if (token) {
    if (user?.id) token.id = user.id;
    const incomingFirst = String(user?.firstName ?? "").trim();
    const incomingLast = String(user?.lastName ?? "").trim();
    const combined = [incomingFirst, incomingLast]
      .filter((part) => part && part.toLowerCase() !== "undefined")
      .join(" ");
    const picked = [combined, user?.name]
      .map((part) => String(part ?? "").replace(/\s+/g, " ").trim())
      .find((part) => part && !/^undefined(\s+undefined)?$/i.test(part) && !/^walk-in\b/i.test(part));
    // Selfie/session updates often omit the name. Keep the name captured at registration.
    if (picked) {
      token.name = picked;
      token.firstName =
        incomingFirst && incomingFirst.toLowerCase() !== "undefined"
          ? incomingFirst
          : picked.split(" ")[0];
      token.lastName =
        incomingLast && incomingLast.toLowerCase() !== "undefined" ? incomingLast : "";
    }
    if (user?.email) token.email = user.email;
    if (user?.mobileNumber) token.mobileNumber = user.mobileNumber;
    token.isEmailVerified = user?.isEmailVerified;
    token.isProfileCompleted = user?.isProfileCompleted;
    token.dateOfBirth = user?.dateOfBirth;
    token.gender = user?.gender;
    token.onBoardingQuestions = user?.onBoardingQuestions;
    token.selfyImage = user?.selfyImage;
    token.selfyImagePath = user?.selfyImagePath;
    token.skinType = user?.skinType;
    token.isOtpVerified = user?.isOtpVerified;
  }
  return token;
};

export const updateSession = (session: Session, token: JWT) => {
  if (token) {
    session.user.id = token?.id as string;
    const first = String(token?.firstName ?? "").trim();
    const last = String(token?.lastName ?? "").trim();
    const combined = [first, last]
      .filter((part) => part && part.toLowerCase() !== "undefined")
      .join(" ");
    const tokenName = String(token?.name ?? "").replace(/\s+/g, " ").trim();
    const displayName =
      [combined, tokenName].find(
        (part) => part && !/^undefined(\s+undefined)?$/i.test(part) && !/^walk-in\b/i.test(part)
      ) || "";
    session.user.name = displayName;
    session.user.firstName = first && first.toLowerCase() !== "undefined" ? first : displayName;
    session.user.lastName = last && last.toLowerCase() !== "undefined" ? last : "";
    session.user.mobileNumber = token?.mobileNumber as string;
    session.user.email = token?.email as string;
    session.user.gender = token?.gender as string;
    session.user.isEmailVerified = token?.isEmailVerified as boolean;
    session.user.isProfileCompleted = token?.isProfileCompleted as boolean;
    session.user.onBoardingQuestions = token?.onBoardingQuestions as any[];
    session.user.selfyImage = token?.selfyImage as string;
    session.user.selfyImagePath = token?.selfyImagePath as string;
    session.user.skinType = token?.skinType as string;
    session.user.isOtpVerified = token?.isOtpVerified as boolean;
  }
  return session;
};

export const authApi = createApi({
  reducerPath: "authApi",
  //baseQuery: fetchBaseQuery({ baseUrl: process.env.NEXT_PUBLIC_API_URL }),
  baseQuery: inititBaseQuery({}),
  tagTypes: ["authApi"],
  endpoints: (builder) => ({
    sendOtp: builder.mutation<
      any,
      { input: string; action: string; inputType: string }
    >({
      query: (body) => {
        return {
          url: API_ROUTES.USER_SEND_OTP,
          method: "POST",
          body,
        };
      },
    }),
    verifyOtp: builder.mutation<
      any,
      { input: string; action: string; otp: number }
    >({
      query: (body) => {
        return {
          url: API_ROUTES.USER_VERIFY_OTP,
          method: "POST",
          body,
        };
      },
    }),
    validateDomain: builder.mutation<any, { subDomain: string }>({
      query: (body) => {
        return {
          url: API_ROUTES.VALIDATE_DOMAIN,
          method: "POST",
          body,
        };
      },
    }),
    fetchBranches: builder.query<any, any>({
      query: () => {
        return {
          url: API_ROUTES.FETCH_BRANCHES,
        };
      },
      transformResponse(response: any) {
        return {
          ...response,
          data: response?.data?.map((item: any) => {
            return {
              label: item,
              name: item,
            };
          }),
        };
      },
    }),
  }),
});

export const {
  useSendOtpMutation,
  useVerifyOtpMutation,
  useLazyFetchBranchesQuery,
  useValidateDomainMutation,
} = authApi;
