import React, { useContext, useState } from "react";
import {
  Card,
  Box,
  Grid,
  Typography,
  Button,
  Chip,
  styled,
  IconButton,
} from "@mui/material";
import { capitalizeWords, shouldForwardProp } from "@/utils/func";
import { Icon } from "@iconify/react";
import Dialog from "@mui/material/Dialog";
import posthog from "posthog-js";
import { SessionContext } from "next-auth/react";
import { usePathname } from "next/navigation";
import { url } from "inspector";
import { useMediaQuery, useTheme } from "@mui/material";
import BuyNowDialog from "./BuyNowDialog";
import NewProductCard from "./NewProductCard";
import { isDrReddysProduct } from "@/lib/product-slot-utils";

interface ProductCardProps {
  ribbenColor?: string;
  _id?: string;
  productBenefits: string;
  name: string;
  productUse: string;
  retailPrice: number;
  matches: any[];
  images: any[];
  enabledMask?: boolean;
  shopifyUrl: string;
  minWidth?: number;
  category?: string;
  discount?: any;
  compact?: boolean;
  cardSx?: any;
  horizontalLayout?: boolean;
  slotNumber?: number | null;
  slotNumbers?: number[] | null;
  isAvailable?: boolean;
  quantity?: number;
}

const StyledProductCard = styled(Card, {
  shouldForwardProp: (prop) =>
    shouldForwardProp<{ enabledMask?: boolean; minWidth?: number }>(
      ["enabledMask", "minWidth"],
      prop
    ),
})<{ enabledMask?: boolean; minWidth?: number }>(
  ({ theme, enabledMask, minWidth }) => ({
    height: "100%",
    fontFamily: 'Roboto, system-ui, -apple-system, "Segoe UI", Arial, sans-serif',

    ...(minWidth && {
      minWidth: minWidth,
      height: "auto",
      padding: 20,
      marginRight: 15,
    }),
    width: "100%",
    padding: 40,
    [theme.breakpoints.only("xs")]: {
      padding: 10,
    },
    display: "flex",
    flexDirection: "column",
    // alignItems: "center",
    // justifyContent: "center",
    position: "relative",
    "& .cta-dialog-box": {
      width: 370,
      height: 300,
    },
    "& .MuiTypography-subtitle1": {
      overflow: "hidden",
      textOverflow: "ellipsis",
      display: "-webkit-box",
      WebkitLineClamp: "2",
      WebkitBoxOrient: "vertical",
      ...(enabledMask && {
        filter: "blur(1rem)",
      }),
      [theme.breakpoints.only("xs")]: {
        lineHeight: 1,
        marginBottom: 10,
      },
    },
    "& .MuiTypography-body1": {
      fontWeight: 500,
      fontSize: 24,
      color: theme.palette.text.secondary,
      overflow: "hidden",
      textOverflow: "ellipsis",
      display: "-webkit-box",
      WebkitLineClamp: "2",
      WebkitBoxOrient: "vertical",
      ...(enabledMask && {
        filter: "blur(1rem)",
      }),
      [theme.breakpoints.only("xs")]: {
        fontSize: 14,
        lineHeight: 1,
        marginBottom: 10,
      },
    },
    "& .product_image": {
      position: "relative",
      width: "100%",
      padding: 10,
      height: 200,
      marginBottom: 20,
      backgroundRepeat: "no-repeat",
      backgroundSize: "contain",
      backgroundPosition: "center",
      ...(enabledMask && {
        filter: "blur(1rem)",
      }),
      [theme.breakpoints.only("xs")]: {
        height: 150,
      },
    },
    "& .product-masking": {
      position: "absolute",
      width: "100%",
      height: "100%",
      paddingLeft: 30,
      paddingRight: 30,
      top: 0,
      left: 0,
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      justifyContent: "center",
    },
    "& .chip": {
      ...(enabledMask && {
        filter: `blur(1rem)`,
      }),
    },
    "& .MuiButton-root": {
      "& svg": {
        color: theme.palette.common.white,
      },
    },
    "& .ribbon": {
      position: "absolute",
      top: 20,
      left: "calc(-1 * var(--f))",
      zIndex: 2,
      fontSize: 14,
      fontWeight: 700,
      color: "white",
      lineHeight: 2.5,
      width: 220,
      paddingInline: "0.20em",
      background: "#cc333f",
      boxSizing: "border-box",
      "--f": "0.5em",
      "--r": "0.8em",
      borderBottom: "var(--f) solid #0005",
      borderRight: "var(--r) solid #0000",
      clipPath:
        "polygon(0 0, 0 calc(100% - var(--f)), var(--f) 100%, var(--f) calc(100% - var(--f)), 100% calc(100% - var(--f)), calc(100% - var(--r)) calc(50% - var(--f) / 2), 100% 0)",
    },
  })
);

const StyledCtaDialogModel = styled(Box)(({ theme }) => ({
  width: 750,
  height: 350,
  position: "relative",
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  justifyContent: "center",
  "& .close-icon-wrapper": {
    position: "absolute",
    top: 0,
    right: 0,
  },
}));
const YellowButton = styled(Button)({
  backgroundColor: "linear-gradient(90deg, #00A76F 0%, #FFDD1B 100%)",
  color: "white",
  borderRadius: "8px",
  padding: "8px 16px",
  "&:hover": {
    backgroundColor: "#E6C418",
  },
});

const ProductCard = ({
  _id,
  name,
  productBenefits,
  productUse,
  matches,
  images,
  retailPrice,
  enabledMask,
  shopifyUrl,
  minWidth,
  category,
  discount,
  compact,
  cardSx,
  horizontalLayout,
  slotNumber,
  slotNumbers,
  isAvailable = true,
  quantity,
}: ProductCardProps) => {
  const sessionContext = useContext(SessionContext);
  const session = sessionContext?.data;
  const pathName = usePathname();
  const theme = useTheme();
  const isDesktop = useMediaQuery(theme.breakpoints.up("md"));
  const showHorizontal = (horizontalLayout || (isDesktop && !compact)) && !minWidth;
  const [openCTA, setOpenCTA] = useState<boolean>(false);
  const [openBuyNow, setOpenBuyNow] = useState<boolean>(false);

  const handleOpenBuyNow = (e: React.MouseEvent) => {
    e.stopPropagation();
    setOpenBuyNow(true);
  };

  const discountValue = isDrReddysProduct({ name, category }) ? 0 : Number(discount?.value ?? 0);
  const hasDiscount = Number.isFinite(discountValue) && discountValue > 0;

  const handlePostHogEvent = (eventName: string) => {
    posthog.capture((session?.user?.firstName ?? "guest") + "_" + eventName, {
      buttonName: "CallToUs",
      location: pathName,
      userId: session?.user?.id,
      userName: session?.user?.firstName,
      gender: session?.user?.gender,
      phone: session?.user?.mobileNumber,
      userImage: session?.user?.selfyImagePath,
      productName: name,
      productPrice: retailPrice,
      category,
      discount,
    });
  };

  const calculateDiscount = (originalPrice: number, discountAmount: number) => {
    if (isNaN(discountAmount)) {
      return originalPrice;
    } else {
      const discountedPrice =
        originalPrice - originalPrice * (discountAmount / 100);
      return discountedPrice.toFixed(0);
    }
  };

  const matchLabel = matches?.[0]?.name?.replace("_", " ") || "";

  const slotLabel =
    Array.isArray(slotNumbers) && slotNumbers.length > 0
      ? `Slot ${slotNumbers.join(", ")}`
      : slotNumber != null
        ? `Slot ${slotNumber}`
        : null;

  return (
    <StyledProductCard
      enabledMask={enabledMask}
      minWidth={minWidth}
      sx={{
        cursor: "default",
        ...(showHorizontal
          ? {
            p: 2,
            borderRadius: 2,
            display: "flex",
            flexDirection: "row",
            alignItems: "center",
            gap: 2,
            overflow: "visible",
            "& .product_image": {
              width: 80,
              minWidth: 80,
              height: 350,
              marginBottom: 0,
              padding: 8,
              borderRadius: 12,
              backgroundColor: "#fff",
            },
            "& .MuiTypography-subtitle1": {
              textAlign: "left",
              WebkitLineClamp: "2",
            },
            "& .MuiTypography-body1": horizontalLayout
              ? {
                display: "none",
              }
              : {
                textAlign: "left",
                WebkitLineClamp: "2",
              },
          }
          : null),
        ...(compact
          ? {
            p: "16px",
            borderRadius: 2,
            minHeight: 300,
            "& .product_image": {
              height: 150,
              marginBottom: 8,
              padding: 8,
            },
            "& .MuiTypography-subtitle1": {
              fontSize: 13,
              WebkitLineClamp: "1",
              textAlign: "center",
              mr: 12
            },
            "& .MuiTypography-body1": {
              fontSize: 12,
              WebkitLineClamp: "1",
              textAlign: "center",
              mr: 2
            },
          }
          : null),
        ...(!showHorizontal && !compact ? { borderRadius: 2, minHeight: 400 } : null),
        ...(cardSx || {}),
      }}
    >
      {/* Slot Number Badge */}
      {slotLabel && (
        <Box
          sx={{
            position: "absolute",
            top: 8,
            right: 8,
            bgcolor: "#0f766e",
            color: "#fff",
            px: 1.5,
            py: 0.5,
            borderRadius: 1,
            fontSize: 14,
            fontWeight: 600,
            zIndex: 3,
          }}
        >
          {slotLabel}
        </Box>
      )}

      {/* Discount Ribbon */}
      {hasDiscount ? (
        <Box component="div" className="ribbon">
          {discountValue}% Flat Discount
        </Box>
      ) : null}
      <Box
        component="div"
        className="product_image"
        sx={{
          // Quote the URL — S3 paths often contain `(52ml)` etc. which break unquoted css url().
          backgroundImage: images?.[0]?.url
            ? `url("${String(images[0].url).replace(/\\/g, "\\\\").replace(/"/g, '\\"')}")`
            : "none",
        }}
      ></Box>
      <Box flexGrow={1} width="100%" sx={{ minWidth: 0, mr: 2 }}>
        <Grid container spacing={compact ? 1 : 2}>
          <Grid item xs={12}>
            {matchLabel ? (
              <Box mb={1}>
                <Chip
                  variant="outlined"
                  className="chip"
                  style={{ borderRadius: 5 }}
                  color="primary"
                  size="small"
                  label={matchLabel}
                />
              </Box>
            ) : null}
            <Typography
              sx={{
                fontFamily:
                  'Roboto, system-ui, -apple-system, "Segoe UI", Arial, sans-serif',
                fontWeight: 500,
                fontStyle: "normal",
                fontSize: "24px",
                lineHeight: "100%",
                letterSpacing: "0%",
                color: "#000",
              }}
              variant="subtitle1"
            >
              {capitalizeWords(name)}
            </Typography>
            {/* <Typography variant="body2">
              {productUse
                .split(" ")
                .map(
                  (word) =>
                    word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()
                )
                .join(" ")}
            </Typography> */}
            {/* {productBenefits && (
              <Box mt={1}>
                <Typography variant="subtitle1">Benefits</Typography>
                <Typography variant="body1">
                  {productBenefits
                    .split(" ")
                    .map(
                      (word) =>
                        word.charAt(0).toUpperCase() +
                        word.slice(1).toLowerCase()
                    )
                    .join(" ")}
                </Typography>
              </Box>
            )} */}
            <Box mt={1}>
              {calculateDiscount(retailPrice, discountValue) ===
                retailPrice && (
                  <Typography color="primary" variant="subtitle1" sx={{ fontSize: "24px" }}>
                    INR.{retailPrice}/-
                  </Typography>
                )}
              {calculateDiscount(retailPrice, discountValue) !==
                retailPrice && (
                  <Box display="flex" flexDirection="column" alignItems="flex-start">
                    <Typography
                      style={{ textDecoration: "line-through" }}
                      variant="subtitle2"
                      sx={{ fontSize: "16px", color: "#6b7280" }}
                    >
                      INR.{retailPrice}/-
                    </Typography>
                    <Typography variant="subtitle2" color="#872121" sx={{ fontSize: "24px", fontWeight: 700 }}>
                      INR.{calculateDiscount(retailPrice, discountValue)}/-
                    </Typography>
                  </Box>
                )}
            </Box>

            {/* {discount?.value && (
              <Box mt={1}>
                <Typography variant="subtitle1" sx={{ fontSize: "24px" }}>
                  Discount: Flat{" "}
                 {discount?.value ? `${discount.value}%` : " "}
                </Typography>
              </Box>
            )} */}

            {showHorizontal && !enabledMask && shopifyUrl && (
              <Button
                variant="contained"
                color="primary"
                onClick={handleOpenBuyNow}
                size="small"
                disabled={!isAvailable}
                sx={{
                  marginTop: 1.5,
                  padding: "6px 12px",
                  typography: "body1",
                  whiteSpace: "nowrap",
                  alignSelf: "flex-start",
                  gap:1,
                  "&.Mui-disabled": {
                    bgcolor: "#9ca3af",
                    color: "#fff",
                  },
                }}
              >
                {isAvailable ? "Buy Now" : "Unavailable"}
                {isAvailable && (
                  <Box
                    component="img"
                    src="/icons/buy.svg"
                    alt="Buy"
                    sx={{ width: 18, height: 18, objectFit: "contain", display: "block" }}
                  />
                )}
              </Button>
            )}
          </Grid>
        </Grid>
      </Box>
      {!showHorizontal && !enabledMask && shopifyUrl && (
        <Button
          variant="contained"
          color="primary"
          onClick={handleOpenBuyNow}
          size="small"
          disabled={!isAvailable}
          startIcon={isAvailable ? <Icon icon="uil:cart" /> : undefined}
          sx={{
            marginTop: 2,
            padding: "6px 12px",
            typography: "body1",
            whiteSpace: "nowrap",
            alignSelf: "stretch",
            "&.Mui-disabled": {
              bgcolor: "#9ca3af",
              color: "#fff",
            },
          }}
        >
          {isAvailable ? "Buy Now" : "Unavailable"}
        </Button>
      )}

      <NewProductCard
        open={openBuyNow}
        onClose={() => setOpenBuyNow(false)}
        imageUrl={images?.[0]?.url}
        id={_id}
        name={name}
        retailPrice={retailPrice}
        discountValue={hasDiscount ? discountValue : undefined}
        matchLabel={matches?.[0]?.name?.replace("_", " ")}
        productUse={productUse}
        productBenefits={productBenefits}
        isAiRecommended={true}
        skinType="all skin types"
        quantity={quantity}
        shopifyUrl={shopifyUrl}
      />

      {!enabledMask && !shopifyUrl && (
        <Button
          variant="contained"
          color="secondary"
          startIcon={<Icon icon="line-md:phone-call-loop" />}
          onClick={() => {
            setOpenCTA(true);
          }}
          size="small"
          sx={{
            marginTop: 2,
            padding: "6px 12px",
            typography: "body1",
            whiteSpace: "nowrap",
          }}
        >
          Call To Order
        </Button>
      )}
      {openCTA && (
        <Dialog open={openCTA}>
          <StyledCtaDialogModel
            style={{ backgroundImage: `url(/images/popupbg.png)` }}
          >
            <Box sx={{ display: "flex", justifyContent: "center" }}>
              <img
                src="/logo/logo_gold_white.png"
                alt="Logo"
                style={{
                  width: "250px",
                  height: "auto",
                  objectFit: "contain",
                }}
              />
            </Box>
            <Box mt={3} sx={{ display: "flex", gap: 2, width: "80%" }}>
              <YellowButton
                onClick={() => window.open("https://leafwater.in/", "_blank")}
              >
                leafwater.in
              </YellowButton>
              <YellowButton href="tel:089770 16605" size="medium">
                Call us at 089770 16605
              </YellowButton>
            </Box>
            <Typography
              color="white"
              paddingTop={3}
              sx={{
                display: "flex",
                justifyContent: "center",
                alignItems: "center",
                textAlign: "center", // Ensures text is centered
              }}
            >
              Tap on the buttons to contact us today to book your appointment!
            </Typography>
            <Box component="div" className="close-icon-wrapper">
              <IconButton
                onClick={() => {
                  setOpenCTA(false);
                }}
              >
                <Icon icon="mdi:close" />
              </IconButton>
            </Box>
          </StyledCtaDialogModel>
        </Dialog>
      )}

      {enabledMask && (
        <Box component="div" className="product-masking">
          <Grid container>
            <Grid item xs={12}>
              <Typography textAlign="center" variant="subtitle2">
                To View more products{" "}
              </Typography>
              <Button
                variant="contained"
                color="secondary"
                startIcon={<Icon icon="line-md:phone-call-loop" />}
                onClick={() => {
                  handlePostHogEvent("click_call_to_us_btn");
                  setOpenCTA(true);
                }}
                size="small"
                sx={{
                  marginTop: 2,
                  padding: "6px 12px",
                  typography: "body1",
                  whiteSpace: "nowrap",
                }}
              >
                Call To Us
              </Button>
            </Grid>
          </Grid>
        </Box>
      )}
    </StyledProductCard>
  );
};

export default ProductCard;
