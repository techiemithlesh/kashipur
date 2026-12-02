import { Helmet } from "react-helmet";
import Footer from "./Footer";
import Header from "./Header";
import "slick-carousel/slick/slick.css";
import "slick-carousel/slick/slick-theme.css";
import { UlbApi } from "../api/endpoints";
import { useEffect, useState } from "react";
import axios from "axios";

export const SITE_NAME = "Kashipur Municipal Corporation";
const DEFAULT_TITLE = "Kashipur Municipal Corporation | Tax Collection, Waste Collection & Monitoring";
const DEFAULT_DESCRIPTION =
  "Official portal of Kashipur Municipal Corporation for user charge (tax) collection, door-to-door waste collection and real-time monitoring of collection vehicles and field teams.";
const DEFAULT_KEYWORDS =
  "Kashipur Municipal Corporation, Kashipur Nagar Nigam, Kashipur, Uttarakhand, tax collection, user charges, waste collection, door to door waste collection, solid waste management, SWM, waste monitoring, vehicle tracking, citizen grievance";

const Layout = ({
  children,
  title,
  description = DEFAULT_DESCRIPTION,
  keywords = DEFAULT_KEYWORDS,
  author = SITE_NAME,
  noIndex = false,
}) => {
  const pageUrl = typeof window !== "undefined" ? `${window.location.origin}${window.location.pathname}` : "";
  const fullTitle = title ? `${title} | ${SITE_NAME}` : DEFAULT_TITLE;
  const [ulbData, setUlbData] = useState(null);
  const ulbId = 1;
  // Fetch ULB data
  useEffect(() => {
    const fetchUlbDtl = async () => {
      // if (!ulbId) return;
      try {
        const res = await axios.post(UlbApi.replace("{id}", ulbId), {});
        const ulb = res?.data?.data;
        if (ulb) {
          setUlbData(ulb);
        }
      } catch (err) {
        setUlbData({ ulb_name: "ULB Info" });
      }
    };

    fetchUlbDtl();
  }, [ulbId]);

  return (
    <>
      <Helmet>
        <html lang="en" />
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{fullTitle}</title>
        <meta name="description" content={description} />
        <meta name="keywords" content={keywords} />
        <meta name="author" content={author} />
        <meta name="robots" content={noIndex ? "noindex, nofollow" : "index, follow"} />
        {pageUrl && <link rel="canonical" href={pageUrl} />}

        {/* Open Graph (WhatsApp, Facebook, LinkedIn link previews) */}
        <meta property="og:type" content="website" />
        <meta property="og:site_name" content={SITE_NAME} />
        <meta property="og:title" content={fullTitle} />
        <meta property="og:description" content={description} />
        {pageUrl && <meta property="og:url" content={pageUrl} />}
        <meta property="og:locale" content="en_IN" />

        {/* Twitter / X */}
        <meta name="twitter:card" content="summary" />
        <meta name="twitter:title" content={fullTitle} />
        <meta name="twitter:description" content={description} />
      </Helmet>

      <div className="flex flex-col bg-white min-h-screen text-[#222222]">
        <Header ulbData={ulbData} />
        <main className="page-header">{children}</main>
        <Footer ulbData={ulbData} />
      </div>
    </>
  );
};

export default Layout;
