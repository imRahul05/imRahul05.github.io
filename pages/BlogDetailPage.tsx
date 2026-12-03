import type React from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { BlogDetailPage as BlogDetailContent } from "../components/blog/BlogDetailPage";

export const BlogDetailPage: React.FC = () => {
  const navigate = useNavigate();
  const { slug } = useParams<{ slug: string }>();

  if (!slug) {
    return <Navigate to="/blogs" replace />;
  }

  const handleBackClick = () => {
    navigate("/blogs");
    window.scrollTo(0, 0);
  };

  return <BlogDetailContent slug={slug} onBack={handleBackClick} />;
};

export default BlogDetailPage;
